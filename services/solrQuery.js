// The API proxy serves only the queries the front end makes. Solr accepts many
// parameters that select other collections, handlers, or parsers, so requests are
// rebuilt from this list instead of being forwarded.
export const webCollections = {
    datasets: 'web-datasets-alias',
    targets: 'web-targets-alias',
    instruments: 'web-instruments-alias',
    instrumentHosts: 'web-instrumenthosts-alias',
    investigations: 'web-investigations-alias',
    targetRelationships: 'web-targetrelationships-alias',
    relationships: 'web-objectrelationships-alias',
    tools: 'web-tools-alias',
    targetMissionRelationshipTypes: 'web-targetmissionrelationshiptypes-alias',
    instrumentSpacecraftRelationshipTypes: 'web-instrumentspacecraftrelationshiptypes-alias',
}

const maxRows = 100
const allowedCollections = new Set(Object.values(webCollections))

// "{!" switches the query parser, and Solr also honors it inside nested queries after
// removing backslash escapes. The client never sends it, or a \u escape.
const isPlainQuery = value => !value.replaceAll('\\', '').includes('{!') && !/\\u/i.test(value)

const allowedParams = {
    q: isPlainQuery,
    fq: isPlainQuery,
    fl: value => /^[\w*,\s-]*$/.test(value), // field names only, no functions or transformers
    rows: value => /^\d{1,3}$/.test(value) && Number(value) <= maxRows,
    start: value => /^\d{1,6}$/.test(value),
}

// Returns the Solr path for a proxied request, or null if the request is not allowed.
export function buildProxyPath(site, searchParams) {
    const collection = getCollection(site)
    if(!collection) { return null }

    const query = new URLSearchParams()
    for(const [name, isValid] of Object.entries(allowedParams)) {
        const values = searchParams.getAll(name)
        if(values.length === 0) { continue }
        if(values.length > 1 || !isValid(values[0])) { return null }
        query.set(name, values[0])
    }
    if(!query.get('q')) { return null }
    query.set('wt', 'json')
    return `/${collection}/select?${query}`
}

function getCollection(site) {
    const [name, collection, ...rest] = [].concat(site)
    if(rest.length > 0) { return null }
    if(name === 'web') { return allowedCollections.has(collection) ? collection : null }
    if(name === 'core' || name === 'heartbeat') { return collection === undefined ? 'pds-alias' : null }
    return null
}
