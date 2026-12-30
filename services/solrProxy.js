import httpProxy from 'http-proxy'

// The API handler supplies the full upstream path; the client's own path is never forwarded.
export function createSolrProxy(target) {
    const proxy = httpProxy.createProxyServer({ target, changeOrigin: true })

    return (req, res, path) => new Promise(resolve => {
        const complete = () => {
            res.off('finish', complete)
            res.off('close', complete)
            resolve()
        }
        res.once('finish', complete)
        res.once('close', complete)
        req.url = path
        const authorization = 'Basic ' + Buffer.from(`${process.env.SOLR_USER}:${process.env.SOLR_PASS}`).toString('base64')
        proxy.web(req, res, { headers: { authorization } }, () => {
            if (res.destroyed || res.writableEnded) return complete()
            if (res.headersSent) return res.destroy()
            res.writeHead(502, { 'Content-Type': 'text/plain' })
            res.end('Unable to reach upstream service')
        })
    })
}
