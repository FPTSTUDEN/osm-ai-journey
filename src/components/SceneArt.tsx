import { useEffect, useState } from 'react'
import { retryImageUrl } from '../providers/retryImageUrl'
import type { PlacePhoto } from '../types/domain'
import { SCENE_VIEW_TRANSITION_CLASS } from './sceneTransition'

const FADE_MS = 400

function sceneUrl(photo: PlacePhoto) {
  return photo.sceneUrl ?? photo.imageUrl
}

/**
 * Scene background. A new photo fades in over the previous one (or over the ambient gradient) once it has
 * loaded, then drifts very slowly (CSS `scene-drift`). The outgoing photo lives in a separate `.scene-art-fade`
 * layer, so `.scene-art img` always matches exactly one image.
 */
export function SceneArt({ photo }: { photo: PlacePhoto | null }) {
  const [current, setCurrent] = useState<PlacePhoto | null>(photo)
  const [previous, setPrevious] = useState<PlacePhoto | null>(null)
  const [loadedId, setLoadedId] = useState<string | null>(null)
  const [failedId, setFailedId] = useState<string | null>(null)
  const [retry, setRetry] = useState<{ id: string; attempt: number } | null>(null)
  // When the photo changes, keep the old one as the layer underneath. Done during render (derived state),
  // not in an effect, so there is no frame where the new photo shows without its fade.
  if ((photo?.id ?? null) !== (current?.id ?? null)) {
    setPrevious(current)
    setCurrent(photo)
  }

  useEffect(() => {
    if (!previous) return
    if (photo && loadedId !== photo.id) return
    const timer = window.setTimeout(() => setPrevious(null), FADE_MS)
    return () => window.clearTimeout(timer)
  }, [loadedId, photo, previous])

  // A view transition is animating this change already: show the image at once.
  const viewTransition = document.documentElement.classList.contains(SCENE_VIEW_TRANSITION_CLASS)
  const ready = viewTransition || loadedId === photo?.id

  return (
    <>
      {previous && <div className={`scene-art-fade ${photo ? '' : 'scene-art-fade-out'}`} aria-hidden="true">
        <img src={sceneUrl(previous)} alt="" />
        <div className="scene-art-shade" />
      </div>}
      {photo && <div className="scene-art" aria-label="Illustrative destination scene art">
        <img key={`${photo.id}:${retry?.id === photo.id ? retry.attempt : 0}`} className={ready ? 'scene-img-ready' : 'scene-img-loading'} src={retry?.id === photo.id && retry.attempt ? retryImageUrl(sceneUrl(photo), retry.attempt) : sceneUrl(photo)} alt="" onLoad={() => { setFailedId(null); setLoadedId(photo.id) }} onError={() => setFailedId(photo.id)} />
        <div className="scene-art-shade" />
        <p className="scene-art-note">Illustrative photo · not a live view · {(photo.distanceMeters ?? 0) > 500 && 'Similar place, not this one · '}{photo.author && `${photo.author} · `}{photo.license && <>{photo.license} · </>}<a href={photo.sourceUrl} target="_blank" rel="noreferrer">source</a></p>
        {failedId === photo.id && <p className="scene-art-error" role="status">Couldn’t load that photo. <button type="button" aria-label={`Reload image: ${photo.title}`} onClick={() => { setLoadedId(null); setRetry((current) => ({ id: photo.id, attempt: (current?.id === photo.id ? current.attempt : 0) + 1 })); setFailedId(null) }}>Reload image</button></p>}
      </div>}
    </>
  )
}
