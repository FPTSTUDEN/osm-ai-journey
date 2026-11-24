export function retryImageUrl(url: string, attempt: number) {
  const parsed = new URL(url)
  parsed.searchParams.set('image-retry', String(attempt))
  return parsed.toString()
}
