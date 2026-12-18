import { Navigate } from 'react-router-dom'

// Where a signed-in person lands, on a phone and on a desktop alike: Today.
// (Desktop used to land on the old writing page, /write.)
export const LANDING = '/today'

// After signing in: from the front door (/, sign in, onboarding) go to the
// landing; anywhere else (e.g. /password after a reset link), stay put.
const FRONT_DOOR = ['/', '/signin', '/onboarding']
export function afterSignInPath(pathname) {
  return FRONT_DOOR.includes(pathname) ? LANDING : null
}

// `/`: the landing once onboarded, otherwise the first-run flow.
export function RootRedirect({ onboarded }) {
  return <Navigate to={onboarded ? LANDING : '/onboarding'} replace />
}

// Any path the app doesn't know goes to the landing. Today is wrapped in
// Protected, so someone signed out is sent on to onboarding or sign in.
export function UnknownRedirect() {
  return <Navigate to={LANDING} replace />
}
