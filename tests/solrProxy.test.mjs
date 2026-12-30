import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import test from 'node:test'
import vm from 'node:vm'
import { createSolrProxy } from '../services/solrProxy.js'
import { buildProxyPath, webCollections } from '../services/solrQuery.js'

async function listen(t, handler) {
    const server = createServer(handler)
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => new Promise(resolve => {
        server.close(resolve)
        server.closeAllConnections()
    }))
    return { server, url: `http://127.0.0.1:${server.address().port}` }
}

async function loadHandler(target) {
    const source = await readFile(new URL('../pages/api/proxy/[...site].js', import.meta.url), 'utf8')
    const module = new vm.SourceTextModule(source)
    await module.link(specifier => {
        const exports = {
            'services/solrProxy': { createSolrProxy },
            'services/solr': { getSolrBaseUrl: () => target },
            'services/solrQuery': { buildProxyPath },
        }[specifier]
        return new vm.SyntheticModule(Object.keys(exports), function () {
            for (const [name, value] of Object.entries(exports)) this.setExport(name, value)
        })
    })
    await module.evaluate()
    return module.namespace.default
}

// Supplies the parts of the Next.js request and response that the handler uses.
function serve(handler, req, res) {
    req.query = { site: req.url.split('?')[0].split('/').slice(3).map(decodeURIComponent) }
    res.status = code => { res.statusCode = code; return res }
    res.json = body => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)) }
    return handler(req, res)
}

test('Solr proxy preserves routing, credentials, status, and response headers', async t => {
    const upstream = await listen(t, (req, res) => {
        res.writeHead(201, { 'Content-Type': 'application/json', 'X-Upstream': 'solr' })
        res.end(JSON.stringify({ url: req.url, host: req.headers.host, authorization: req.headers.authorization }))
    })
    const handler = await loadHandler(`${upstream.url}/solr`)
    const frontend = await listen(t, (req, res) => {
        serve(handler, req, res)
    })
    for (const [path, expected] of [
        ['/api/proxy/core?q=title%3AMars&rows=2', '/solr/pds-alias/select?q=title%3AMars&rows=2&wt=json'],
        ['/api/proxy/heartbeat?q=*%3A*', '/solr/pds-alias/select?q=*%3A*&wt=json'],
        ['/api/proxy/web/web-targets-alias?q=identifier%3Aexample&collection=other&shards=other&qt=%2Fadmin&wt=xml', '/solr/web-targets-alias/select?q=identifier%3Aexample&wt=json'],
    ]) {
        const response = await fetch(`${frontend.url}${path}`, { headers: { Authorization: 'Bearer client-token' } })
        assert.equal(response.status, 201)
        assert.equal(response.headers.get('x-upstream'), 'solr')
        const body = await response.json()
        assert.equal(body.url, expected)
        assert.equal(body.host, new URL(upstream.url).host)
        assert.equal(body.authorization, 'Basic ' + Buffer.from(`${process.env.SOLR_USER}:${process.env.SOLR_PASS}`).toString('base64'))
        assert.notEqual(body.authorization, 'Bearer client-token')
    }
})

test('Solr proxy returns a generic 502 when the upstream refuses a connection', async t => {
    const upstream = await listen(t, () => {})
    await new Promise(resolve => upstream.server.close(resolve))
    const proxy = createSolrProxy(upstream.url)
    const frontend = await listen(t, (req, res) => proxy(req, res, '/select'))
    const response = await fetch(`${frontend.url}/api/proxy/core`)
    assert.equal(response.status, 502)
    assert.equal(await response.text(), 'Unable to reach upstream service')
})

test('Solr proxy completes its promise after the response finishes', async t => {
    const upstream = await listen(t, (_req, res) => res.end('OK'))
    const proxy = createSolrProxy(upstream.url)
    let completed
    const done = new Promise(resolve => { completed = resolve })
    const frontend = await listen(t, async (req, res) => {
        await proxy(req, res, '/select')
        completed()
    })
    const response = await fetch(frontend.url)
    assert.equal(await response.text(), 'OK')
    await done
})

test('Solr proxy rejects disallowed requests without contacting Solr', async t => {
    let upstreamRequests = 0
    const upstream = await listen(t, (_req, res) => { upstreamRequests++; res.end('{}') })
    const handler = await loadHandler(`${upstream.url}/solr`)
    const frontend = await listen(t, (req, res) => serve(handler, req, res))
    const status = async (path, options) => (await fetch(`${frontend.url}/api/proxy/${path}`, options)).status

    for (const path of [
        'web/other?q=*:*',
        'web?q=*:*',
        'web/web-targets-alias/extra?q=*:*',
        'web/web-targets-alias%2F..%2Fother?q=*:*',
        'web/constructor?q=*:*',
        'core/..%2f..%2fother/select?q=*:*',
        'core/..%2f..%2fadmin%2fcores?action=STATUS&q=*:*',
        'internal?message=ENABLE_BACKUP_MODE',
        'core',
        'core?q=',
        'core?q=a&q=b',
    ]) assert.equal(await status(path), 400, path)
    for (const method of ['POST', 'PUT', 'DELETE']) assert.equal(await status('core?q=*:*', { method }), 405, method)
    assert.equal(upstreamRequests, 0)
})

const build = params => buildProxyPath(['core'], new URLSearchParams(params))

test('proxy queries cannot switch the Solr parser or add computed fields', () => {
    const join = '!join from=a to=a fromIndex=other}b:c'
    for (const q of [
        `{${join}`,
        `x OR {${join}`,
        `_query_:"{${join}"`,
        `_quer\\y_:"{\\${join}"`,
        `_query_:"\\u007b${join}"`,
        `_query_:"{\\u0021${join.slice(1)}"`,
    ]) {
        assert.equal(build({ q }), null, q)
        assert.equal(build({ q: '*:*', fq: q }), null, q)
    }
    for (const fl of ['[subquery]', 'x:[subquery]', 'query($x)', 'id,sum(a,b)', '${x}']) {
        assert.equal(build({ q: '*:*', fl }), null, fl)
    }
    for (const rows of ['101', '1000000', '-1', '1e9', '']) assert.equal(build({ q: '*:*', rows }), null, rows)
    for (const start of ['-1', '10000000', 'x']) assert.equal(build({ q: '*:*', start }), null, start)
})

test('proxy forwards the query shapes the front end sends unchanged', () => {
    const lid = 'urn\\:nasa\\:pds\\:context\\:target\\:asteroid.101955_bennu'
    for (const params of [
        { q: `identifier:"${lid}"`, rows: '50', start: '0' },
        { q: `data_class:* AND (identifier:"${lid}" OR instrument_ref:${lid}\\:\\:*)`, fl: 'identifier, title, instrument_ref', rows: '50', start: '50' },
        { q: '(product_class:"Product_Bundle" AND -instrument_ref:[* TO *] AND (a:b))', fl: '*' },
        { q: '"Mars"', fq: 'facet_pds_model_version:"1,pds3" AND facet_type:"1,data_set"', fl: 'identifier,title,resLocation', rows: '10' },
    ]) {
        const forwarded = new URL(build(params), 'http://solr').searchParams
        assert.deepEqual(Object.fromEntries(forwarded), { ...params, wt: 'json' })
    }
    for (const collection of Object.values(webCollections)) {
        assert.ok(buildProxyPath(['web', collection], new URLSearchParams({ q: '*:*' })).startsWith(`/${collection}/select?`))
    }
})
