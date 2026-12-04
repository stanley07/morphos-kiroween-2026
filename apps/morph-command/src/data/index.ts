// apps/morph-command/src/data/index.ts
import type { SimulatedDataStore, Result, StructuredError } from '@morphos/core'

// ─── Data model types ────────────────────────────────────────────────────────

export type IncidentStatus   = 'open' | 'in-progress' | 'resolved'
export type IncidentPriority = 'low' | 'medium' | 'high' | 'critical'
export type ResourceType     = 'personnel' | 'vehicle' | 'equipment'
export type ResourceStatus   = 'available' | 'deployed' | 'unavailable'

export interface Incident {
  id:        string
  title:     string
  priority:  IncidentPriority
  status:    IncidentStatus
  createdAt: string
  updatedAt: string
}

export interface Resource {
  id:         string
  name:       string
  type:       ResourceType
  assignedTo: string | null
  status:     ResourceStatus
}

export interface ActivityEntry {
  id:         string
  incidentId: string
  actorId:    string
  action:     string
  timestamp:  string
}

export type SeverityCounts = Record<IncidentPriority, number>

export interface CommandState {
  incidents:      Incident[]
  resources:      Resource[]
  activity:       ActivityEntry[]
  severityCounts: SeverityCounts
}

// ─── Event types ─────────────────────────────────────────────────────────────

export interface IncidentUpdatedPayload {
  incidentId: string
  oldStatus:  IncidentStatus
  newStatus:  IncidentStatus
  actorId:    string
}

export interface ResourceAssignedPayload {
  resourceId:  string
  incidentId:  string
}

export type CommandEvent =
  | { type: 'IncidentUpdated'; payload: IncidentUpdatedPayload }
  | { type: 'ResourceAssigned'; payload: ResourceAssignedPayload }

export interface CommandEventMap {
  IncidentUpdated:  IncidentUpdatedPayload
  ResourceAssigned: ResourceAssignedPayload
}

// ─── Seed data ────────────────────────────────────────────────────────────────

const SEED_INCIDENTS: Incident[] = [
  { id: 'inc-001', title: 'Grid Sector 7 Power Anomaly',   priority: 'critical', status: 'open',        createdAt: '2026-11-23T08:00:00.000Z', updatedAt: '2026-11-23T08:00:00.000Z' },
  { id: 'inc-002', title: 'Northern Bridge Structural Alert', priority: 'high', status: 'open',          createdAt: '2026-11-23T09:15:00.000Z', updatedAt: '2026-11-23T09:15:00.000Z' },
  { id: 'inc-003', title: 'Warehouse Hazmat Containment',   priority: 'medium', status: 'in-progress',  createdAt: '2026-11-23T07:30:00.000Z', updatedAt: '2026-11-23T10:00:00.000Z' },
  { id: 'inc-004', title: 'Downtown Traffic Signal Fault',  priority: 'low',    status: 'in-progress',  createdAt: '2026-11-23T10:45:00.000Z', updatedAt: '2026-11-23T11:00:00.000Z' },
  { id: 'inc-005', title: 'Marina Fuel Spill (Contained)',  priority: 'medium', status: 'resolved',     createdAt: '2026-11-22T14:00:00.000Z', updatedAt: '2026-11-23T06:00:00.000Z' },
]

const SEED_RESOURCES: Resource[] = [
  { id: 'res-001', name: 'Response Team Alpha',  type: 'personnel', assignedTo: 'inc-001', status: 'deployed'   },
  { id: 'res-002', name: 'Utility Truck 4',      type: 'vehicle',   assignedTo: 'inc-001', status: 'deployed'   },
  { id: 'res-003', name: 'Hazmat Unit Bravo',    type: 'personnel', assignedTo: 'inc-003', status: 'deployed'   },
  { id: 'res-004', name: 'Decon Equipment Set',  type: 'equipment', assignedTo: 'inc-003', status: 'deployed'   },
  { id: 'res-005', name: 'Traffic Control Van',  type: 'vehicle',   assignedTo: 'inc-004', status: 'deployed'   },
  { id: 'res-006', name: 'Engineering Crew C',   type: 'personnel', assignedTo: 'inc-002', status: 'deployed'   },
  { id: 'res-007', name: 'Rescue Drone Fleet',   type: 'equipment', assignedTo: null,      status: 'available'  },
  { id: 'res-008', name: 'Command Support Van',  type: 'vehicle',   assignedTo: null,      status: 'available'  },
]

const SEED_ACTIVITY: ActivityEntry[] = [
  { id: 'act-001', incidentId: 'inc-003', actorId: 'operator', action: 'Status changed from open to in-progress',     timestamp: '2026-11-23T10:00:00.000Z' },
  { id: 'act-002', incidentId: 'inc-004', actorId: 'operator', action: 'Status changed from open to in-progress',     timestamp: '2026-11-23T11:00:00.000Z' },
  { id: 'act-003', incidentId: 'inc-005', actorId: 'operator', action: 'Status changed from in-progress to resolved', timestamp: '2026-11-23T06:00:00.000Z' },
]

// ─── Helper ───────────────────────────────────────────────────────────────────

function computeSeverityCounts(incidents: Incident[]): SeverityCounts {
  const counts: SeverityCounts = { low: 0, medium: 0, high: 0, critical: 0 }
  for (const inc of incidents) {
    if (inc.status === 'open') {
      counts[inc.priority]++
    }
  }
  return counts
}

function cloneIncidents(src: Incident[]): Incident[] {
  return src.map(i => ({ ...i }))
}
function cloneResources(src: Resource[]): Resource[] {
  return src.map(r => ({ ...r }))
}
function cloneActivity(src: ActivityEntry[]): ActivityEntry[] {
  return src.map(a => ({ ...a }))
}

// ─── Store factory ────────────────────────────────────────────────────────────

function createCommandStore(): SimulatedDataStore<CommandState, CommandEvent> {
  let incidents: Incident[]  = cloneIncidents(SEED_INCIDENTS)
  let resources: Resource[]  = cloneResources(SEED_RESOURCES)
  let activity:  ActivityEntry[] = cloneActivity(SEED_ACTIVITY)
  let actCounter = SEED_ACTIVITY.length
  const listeners = new Set<() => void>()

  function notify() {
    for (const l of listeners) l()
  }

  function seed() {
    incidents  = cloneIncidents(SEED_INCIDENTS)
    resources  = cloneResources(SEED_RESOURCES)
    activity   = cloneActivity(SEED_ACTIVITY)
    actCounter = SEED_ACTIVITY.length
  }

  return {
    initialize() {
      seed()
      notify()
    },

    getState(): Readonly<CommandState> {
      return Object.freeze({
        incidents:      incidents.map(i => ({ ...i })),
        resources:      resources.map(r => ({ ...r })),
        activity:       activity.map(a => ({ ...a })),
        severityCounts: computeSeverityCounts(incidents),
      })
    },

    dispatch(event: CommandEvent): Result<CommandState, StructuredError> {
      if (event.type === 'IncidentUpdated') {
        const { incidentId, oldStatus, newStatus, actorId } = event.payload
        const idx = incidents.findIndex(i => i.id === incidentId)
        if (idx === -1) {
          return {
            ok: false,
            error: {
              code: 'REFERENTIAL_INTEGRITY',
              message: `Incident '${incidentId}' does not exist`,
              fields: { incidentId: ['Unknown incident id'] },
            },
          }
        }
        const inc = incidents[idx]!
        incidents[idx] = { ...inc, status: newStatus, updatedAt: new Date().toISOString() }
        actCounter++
        activity.unshift({
          id: `act-${String(actCounter).padStart(3, '0')}`,
          incidentId,
          actorId,
          action: `Status changed from ${oldStatus} to ${newStatus}`,
          timestamp: new Date().toISOString(),
        })
        notify()
        return { ok: true, value: this.getState() as CommandState }
      }

      if (event.type === 'ResourceAssigned') {
        const { resourceId, incidentId } = event.payload
        const rIdx = resources.findIndex(r => r.id === resourceId)
        const iIdx = incidents.findIndex(i => i.id === incidentId)
        if (rIdx === -1) {
          return {
            ok: false,
            error: {
              code: 'REFERENTIAL_INTEGRITY',
              message: `Resource '${resourceId}' does not exist`,
              fields: { resourceId: ['Unknown resource id'] },
            },
          }
        }
        if (iIdx === -1) {
          return {
            ok: false,
            error: {
              code: 'REFERENTIAL_INTEGRITY',
              message: `Incident '${incidentId}' does not exist`,
              fields: { incidentId: ['Unknown incident id'] },
            },
          }
        }
        resources[rIdx] = { ...resources[rIdx]!, assignedTo: incidentId, status: 'deployed' }
        notify()
        return { ok: true, value: this.getState() as CommandState }
      }

      return {
        ok: false,
        error: { code: 'UNKNOWN_EVENT', message: 'Unrecognised event type' },
      }
    },

    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },

    reset() {
      seed()
      notify()
    },
  }
}

// ─── Singleton for the command app ────────────────────────────────────────────

export const commandStore = createCommandStore()
export { createCommandStore }
