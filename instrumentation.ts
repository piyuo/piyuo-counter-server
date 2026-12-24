export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return
  const { StorageError, store } = await import('@/lib/storage/filesystem')
  try {
    await store.initialize()
  } catch (error) {
    console.warn('storage-startup:', error instanceof StorageError ? error.code : 'filesystem-error')
  }
}
