import { useMessages } from '@/shared/i18n'
import { Alert, FormAlert } from '@/shared/ui'
import { linkIdentityMessages } from '../i18n'
import type { LinkFailure } from '../model/linkFailure'

/** ACC-04 : refus d'une liaison ou d'un retrait, au-dessus de la liste des fournisseurs. */
export function LinkFailureAlert({ failure }: { readonly failure: LinkFailure }) {
  const t = useMessages(linkIdentityMessages)
  switch (failure.kind) {
    case 'already-linked':
      return <Alert variant="error">{t('alreadyLinked')}</Alert>
    case 'last-method':
      return <Alert variant="error">{t('lastMethod')}</Alert>
    case 'reauth-required':
    case 'gone':
      return null
    case 'rate-limited':
    case 'network':
    case 'unexpected':
      return <FormAlert failure={failure} />
  }
}
