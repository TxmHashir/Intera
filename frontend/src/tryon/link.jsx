/**
 * Shim so ported try-on components that were written for `next/link` work under
 * react-router without edits: it accepts Next's `href` and forwards it as
 * react-router's `to`.
 * Author: Muhammad Hashir Javed
 */
import { Link as RouterLink } from 'react-router-dom'

export default function Link({ href, to, ...rest }) {
  return <RouterLink to={to ?? href ?? '#'} {...rest} />
}
