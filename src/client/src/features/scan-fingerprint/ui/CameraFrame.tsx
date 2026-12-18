import type { ReactNode, RefObject } from 'react'

/**
 * Confiance-Cles : l'image de la caméra, le cadre de visée et la ligne d'état. Sans `videoRef`, le cadre reste vide
 * et occupé (`aria-busy`) pendant l'enregistrement de la vérification (ADR 0059).
 */
export function CameraFrame({
  label,
  videoRef,
  status,
}: {
  readonly label: string
  readonly videoRef?: RefObject<HTMLVideoElement | null>
  readonly status?: ReactNode
}) {
  return (
    <div className="relative grid h-60 place-items-center overflow-hidden rounded-[14px] bg-camera-bg">
      {videoRef === undefined ? (
        <div role="img" aria-label={label} aria-busy="true" className="absolute inset-0" />
      ) : (
        <video
          ref={videoRef}
          muted
          playsInline
          aria-label={label}
          className="absolute inset-0 size-full object-cover"
        />
      )}
      <Viewfinder />
      {status !== undefined && (
        <span
          role="status"
          className="absolute inset-x-0 bottom-3 text-center text-[13px] text-camera-fg"
        >
          {status}
        </span>
      )}
    </div>
  )
}

/** Les quatre coins du cadre de visée (Confiance-Cles), dans la teinte `--camera-fg`. */
function Viewfinder() {
  return (
    <svg
      width="168"
      height="168"
      viewBox="0 0 168 168"
      fill="none"
      stroke="currentColor"
      strokeWidth="4"
      strokeLinecap="round"
      aria-hidden="true"
      className="relative text-camera-fg"
    >
      <path d="M2 34V10a8 8 0 0 1 8-8h24M134 2h24a8 8 0 0 1 8 8v24M166 134v24a8 8 0 0 1-8 8h-24M34 166H10a8 8 0 0 1-8-8v-24" />
    </svg>
  )
}
