import { getCoreSelectUrl, getWebCollectionSelectUrl } from 'services/solr'
import { webCollections } from 'services/solrQuery'

const isServer = typeof window === 'undefined'
const appOrigin = (typeof window !== "undefined" ? window.location.origin : 'http://localhost:3000')

const webProxy = `${appOrigin}/api/proxy/web`
const coreProxy = `${appOrigin}/api/proxy/core`
const heartbeatProxy = `${appOrigin}/api/proxy/heartbeat`

const coreSelect = getCoreSelectUrl()
const webSelect = (collection) => getWebCollectionSelectUrl(collection)

export default {
    heartbeat: isServer ? coreSelect : `${heartbeatProxy}`,
    defaultCore: isServer ? coreSelect : `${coreProxy}`,
    datasetWeb: isServer ? webSelect(webCollections.datasets) : `${webProxy}/${webCollections.datasets}`,
    datasetCore: isServer ? coreSelect : `${coreProxy}`,
    targetsWeb: isServer ? webSelect(webCollections.targets) : `${webProxy}/${webCollections.targets}`,
    targetRelationships: isServer ? webSelect(webCollections.targetRelationships) : `${webProxy}/${webCollections.targetRelationships}`,
    targetsCore: isServer ? coreSelect : `${coreProxy}`,
    instrumentsWeb: isServer ? webSelect(webCollections.instruments) : `${webProxy}/${webCollections.instruments}`,
    instrumentsCore: isServer ? coreSelect : `${coreProxy}`,
    spacecraftWeb: isServer ? webSelect(webCollections.instrumentHosts) : `${webProxy}/${webCollections.instrumentHosts}`,
    spacecraftCore: isServer ? coreSelect : `${coreProxy}`,
    missionsWeb: isServer ? webSelect(webCollections.investigations) : `${webProxy}/${webCollections.investigations}`,
    missionsCore: isServer ? coreSelect : `${coreProxy}`,
    relationships: isServer ? webSelect(webCollections.relationships) : `${webProxy}/${webCollections.relationships}`,
    targetMissionRelationshipTypes: isServer ? webSelect(webCollections.targetMissionRelationshipTypes) : `${webProxy}/${webCollections.targetMissionRelationshipTypes}`,
    instrumentSpacecraftRelationshipTypes: isServer ? webSelect(webCollections.instrumentSpacecraftRelationshipTypes) : `${webProxy}/${webCollections.instrumentSpacecraftRelationshipTypes}`,
    tools: isServer ? webSelect(webCollections.tools) : `${webProxy}/${webCollections.tools}`,
}
