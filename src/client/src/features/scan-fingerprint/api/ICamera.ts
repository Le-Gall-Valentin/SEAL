/** KEY-53, ADR 0059 (décision 4) : la caméra de l'appareil ; les tests en fournissent une fausse. */
export interface ICamera {
  /** Une piste vidéo, la caméra arrière de préférence ; rejette avec l'erreur de `getUserMedia`. */
  open(): Promise<MediaStream>
}
