import { createSolrProxy } from 'services/solrProxy'
import { buildProxyPath } from 'services/solrQuery'
import { getSolrBaseUrl } from 'services/solr'

const proxy = createSolrProxy(getSolrBaseUrl())

export default async function handler(req, res) {
    if(req.method !== 'GET') {
        res.setHeader('Allow', 'GET')
        return res.status(405).json({ message: 'Method not allowed' })
    }
    const path = buildProxyPath(req.query.site, new URL(req.url, 'http://localhost').searchParams)
    if(!path) {
        return res.status(400).json({ message: 'Invalid proxy request' })
    }
    return proxy(req, res, path)
}
