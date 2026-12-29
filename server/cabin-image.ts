// Menu image checks. The browser never chooses the stored file name or path.

export const CABIN_IMAGE_BUCKET = 'cabin-menu-images'
export const CABIN_IMAGE_MAX_BYTES = 2 * 1024 * 1024

const PATH_RE =
  /^menus\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/

export type CabinImageKind = { mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' }

export function safeCabinImagePath(path: string) {
  return PATH_RE.test(path)
}

export function detectCabinImage(bytes: Uint8Array): CabinImageKind | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' }
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' }
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' }
  }
  return null
}

export function newCabinImagePath(menuId: string, ext: CabinImageKind['ext']) {
  return `menus/${menuId}/${crypto.randomUUID()}.${ext}`
}

export async function uploadCabinImage(
  supabaseUrl: string,
  serviceRoleKey: string,
  path: string,
  bytes: Uint8Array,
  mime: CabinImageKind['mime'],
) {
  if (!safeCabinImagePath(path)) return false
  const response = await fetch(`${supabaseUrl}/storage/v1/object/${CABIN_IMAGE_BUCKET}/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceRoleKey}`,
      apikey: serviceRoleKey,
      'Content-Type': mime,
      'x-upsert': 'false',
    },
    body: bytes,
    signal: AbortSignal.timeout(15_000),
  })
  return response.ok
}

export async function deleteCabinImage(supabaseUrl: string, serviceRoleKey: string, path: string) {
  if (!safeCabinImagePath(path)) return false
  const response = await fetch(`${supabaseUrl}/storage/v1/object/${CABIN_IMAGE_BUCKET}/${path}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${serviceRoleKey}`,
      apikey: serviceRoleKey,
    },
    signal: AbortSignal.timeout(15_000),
  })
  return response.ok || response.status === 404
}
