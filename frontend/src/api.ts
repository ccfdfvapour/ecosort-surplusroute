export class ApiError extends Error { constructor(message:string, public status=0) { super(message) } }
export async function api<T>(path:string, init?:RequestInit):Promise<T> {
  let response:Response
  try { response = await fetch('/api'+path, { ...init, headers:{...(!((init?.body) instanceof FormData) ? {'Content-Type':'application/json'} : {}),...init?.headers}, signal:AbortSignal.timeout(35000) }) }
  catch { throw new ApiError('The local server is unavailable. Start FastAPI on port 8765. Photo sorting can still run in your browser.') }
  if (!response.ok) {
    const data = await response.json().catch(()=>({detail:'The request could not be completed.'}))
    throw new ApiError(typeof data.detail === 'string' ? data.detail : data.detail?.map((e:{msg:string})=>e.msg).join(' · ') || 'Invalid request.', response.status)
  }
  return response.status === 204 ? undefined as T : response.json()
}
