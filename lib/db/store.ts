import type { Alert, Listing, PushSubscriptionRecord, Region, ScanStats } from '../types'

export interface MarketStat {
  medianUsd: number
  sampleCount: number
  /** How the sample was gathered — exact storage variant, or the whole model. */
  basis: 'exact' | 'model'
}

export interface ListingQuery {
  alertId?: string
  clientId?: string
  minDealScore?: number
  limit?: number
  since?: string
}

export interface Store {
  init(): Promise<void>
  driver: 'postgres' | 'memory'

  touchClient(clientId: string, region?: Region | null): Promise<void>
  getClientRegion(clientId: string): Promise<Region | null>
  setClientRegion(clientId: string, region: Region): Promise<void>

  listAlerts(clientId: string): Promise<Alert[]>
  getAlert(id: string): Promise<Alert | null>
  listEnabledAlerts(): Promise<Alert[]>
  saveAlert(alert: Alert): Promise<Alert>
  deleteAlert(id: string, clientId: string): Promise<boolean>
  markAlertScanned(id: string, matched: boolean): Promise<void>

  /** Inserts listings, returning only the ones that were not already stored. */
  insertListings(listings: Listing[]): Promise<Listing[]>
  getListings(q: ListingQuery): Promise<Listing[]>
  marketStat(deviceKey: string, condition: string): Promise<MarketStat | null>

  recordMatches(alertId: string, listingIds: string[]): Promise<string[]>
  pendingNotifications(alertId: string): Promise<Listing[]>
  markNotified(alertId: string, listingIds: string[]): Promise<void>

  savePushSubscription(sub: PushSubscriptionRecord): Promise<void>
  listPushSubscriptions(clientId: string): Promise<PushSubscriptionRecord[]>
  deletePushSubscription(endpoint: string): Promise<void>

  recordScanRun(stats: ScanStats): Promise<void>
  lastScanRun(): Promise<{ finishedAt: string; stats: ScanStats } | null>
}
