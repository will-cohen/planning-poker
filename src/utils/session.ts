import type { CRDTState, Role } from '../types'

const SESSIONS_KEY = 'planning-poker:sessions'
const LEGACY_LAST_SESSION_KEY = 'planning-poker:last-session'

export interface StoredSession {
  mode: 'create' | 'join'
  roomId: string
  roomName?: string
  savedAt: number
  user: {
    id: string
    name: string
    profileIcon: string
    role: Role
  }
}

type StoredSessionsByRoom = Record<string, StoredSession>

function isValidStoredSession(value: unknown): value is StoredSession {
  const session = value as StoredSession | null | undefined
  return Boolean(session && session.roomId && session.user?.id && session.user?.name)
}

// One-time migration from the old single "last session" key to the per-room map,
// so a browser that already had a session saved doesn't lose its identity.
function migrateLegacySession(): StoredSessionsByRoom {
  const legacyRaw = localStorage.getItem(LEGACY_LAST_SESSION_KEY)
  localStorage.removeItem(LEGACY_LAST_SESSION_KEY)
  if (!legacyRaw) {
    return {}
  }

  try {
    const legacy = JSON.parse(legacyRaw) as Partial<StoredSession>
    if (!isValidStoredSession(legacy)) {
      return {}
    }

    const migrated: StoredSessionsByRoom = {
      [legacy.roomId]: { ...legacy, savedAt: legacy.savedAt ?? Date.now() },
    }
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(migrated))
    return migrated
  } catch {
    return {}
  }
}

function readSessionsByRoom(): StoredSessionsByRoom {
  const raw = localStorage.getItem(SESSIONS_KEY)
  if (!raw) {
    return migrateLegacySession()
  }

  try {
    const parsed = JSON.parse(raw) as StoredSessionsByRoom
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeSessionsByRoom(sessions: StoredSessionsByRoom): void {
  localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions))
}

/** Persist the local identity used for a specific room, keyed by room ID. */
export function saveSession(session: Omit<StoredSession, 'savedAt'>): void {
  const sessions = readSessionsByRoom()
  sessions[session.roomId] = { ...session, savedAt: Date.now() }
  writeSessionsByRoom(sessions)
}

/** Look up the locally stored identity for a specific room, if any. */
export function loadSession(roomId: string): StoredSession | null {
  const stored = readSessionsByRoom()[roomId]
  return isValidStoredSession(stored) ? stored : null
}

/** Most recently used stored session across all rooms, for the generic "resume" prompt. */
export function loadMostRecentSession(): StoredSession | null {
  const sessions = Object.values(readSessionsByRoom()).filter(isValidStoredSession)
  if (sessions.length === 0) {
    return null
  }

  return sessions.reduce((latest, current) => (current.savedAt > latest.savedAt ? current : latest))
}

/** Forget the locally stored identity for a specific room. */
export function clearSession(roomId: string): void {
  const sessions = readSessionsByRoom()
  if (roomId in sessions) {
    delete sessions[roomId]
    writeSessionsByRoom(sessions)
  }
}

export function buildSessionExportRows(state: CRDTState): Array<Record<string, string>> {
  return state.votables.map((votable) => {
    const votes = votable.votes.map((vote) => String(vote.score))
    const numericVotes = votable.votes
      .map((vote) => (typeof vote.score === 'number' ? vote.score : Number(vote.score)))
      .filter((value) => Number.isFinite(value))

    const min = numericVotes.length > 0 ? Math.min(...numericVotes) : null
    const max = numericVotes.length > 0 ? Math.max(...numericVotes) : null
    const spread = min !== null && max !== null ? String(max - min) : ''

    return {
      id: votable.id,
      name: votable.name,
      link: votable.link ?? '',
      description: votable.description ?? '',
      status: votable.status,
      finalEstimate: votable.finalEstimate !== undefined ? String(votable.finalEstimate) : '',
      voteCount: String(votable.votes.length),
      voteValues: votes.join('|'),
      voteSpread: spread,
    }
  })
}

function csvEscape(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`
  }

  return value
}

export function buildSessionCsv(state: CRDTState): string {
  const rows = buildSessionExportRows(state)
  const headers = ['id', 'name', 'link', 'description', 'status', 'finalEstimate', 'voteCount', 'voteValues', 'voteSpread']

  const lines = [headers.join(',')]
  rows.forEach((row) => {
    lines.push(headers.map((header) => csvEscape(row[header] ?? '')).join(','))
  })

  return lines.join('\n')
}

export function buildSessionJson(state: CRDTState): string {
  const exportState = {
    room: {
      id: state.room.id,
      name: state.room.name,
      status: state.room.status,
      createdAt: state.room.createdAt,
      facilitator: state.room.facilitator.name,
      voterCount: state.room.voters.length,
      observerCount: state.room.observers.length,
    },
    exportedAt: Date.now(),
    items: buildSessionExportRows(state),
  }

  return JSON.stringify(exportState, null, 2)
}
