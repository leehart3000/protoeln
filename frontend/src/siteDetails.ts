import { SITE } from './site'

// Whether site.ts's details are true of the site being looked at. A copy of ProtoELN whose
// site.ts was never changed mustn't name our operator as responsible for its data, so they apply
// only at the addresses they're for, and on your own computer, which only you can see.
export function siteDetailsApply({ origin, hostname }: { origin: string; hostname: string }) {
  return SITE.addresses.includes(origin) || hostname === 'localhost' || hostname === '127.0.0.1'
}
