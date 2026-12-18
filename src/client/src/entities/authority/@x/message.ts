// API croisée de authority pour l'entité message (ADR 0012, ADR 0049) : la liste de révocation vérifiée (KEY-13,
// KEY-14), consultée à l'étape 6 de 7.7.
export {
  StaleRevocationListError,
  useRevocationListIssuedAt,
  useRevocationReader,
} from '../model/revocationList'
// AuthorityApiProvider : réservé aux tests du moteur, qui servent leur liste ; le code n'utilise que useRevocationReader.
export { AuthorityApiProvider } from '../model/authorityApiPort'
export type { IAuthorityApi } from '../api/IAuthorityApi'
