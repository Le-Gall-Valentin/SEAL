import { useId } from 'react'
import type { LinkedIdentity, LoginMethods } from '@/entities/account'
import {
  OAUTH_PROVIDER_IDS,
  type OAuthProviderId,
  ProviderLogo,
  useOAuthProviderName,
  useOAuthProviders,
} from '@/entities/oauth-provider'
import { LinkButton, LinkFailureAlert, useLinkIdentity } from '@/features/link-identity'
import { useMessages } from '@/shared/i18n'
import { settingsMessages } from '../i18n'

/**
 * ACC-04 : les fournisseurs proposés sont ceux que le serveur a configurés, plus ceux déjà liés, qu'on peut toujours
 * délier ; dans l'ordre de la maquette.
 */
export function linkedAccountRows(
  configured: readonly OAuthProviderId[],
  identities: readonly LinkedIdentity[],
): readonly { readonly provider: OAuthProviderId; readonly identity: LinkedIdentity | null }[] {
  return OAUTH_PROVIDER_IDS.flatMap((provider) => {
    const identity = identities.find((linked) => linked.provider === provider) ?? null
    return identity !== null || configured.includes(provider) ? [{ provider, identity }] : []
  })
}

/** ACC-04, Parametres-Ordinateur : carte « Comptes liés », « Lié · courriel » ou « Non lié », « Lier » et « Délier ». */
export function LinkedAccountsCard({
  methods,
  onReauthRequired,
  headingLevel,
}: {
  readonly methods: LoginMethods
  readonly onReauthRequired: (retry: () => void) => void
  readonly headingLevel: 2 | 3
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const t = useMessages(settingsMessages)
  const name = useOAuthProviderName()
  const titleId = useId()
  const actions = useLinkIdentity(onReauthRequired)
  const rows = linkedAccountRows(useOAuthProviders(), methods.identities)
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-4 rounded-[18px] bg-surface p-4 inset-ring inset-ring-line sm:p-6"
    >
      <div>
        <Heading id={titleId} className="m-0 text-[16px] font-bold">
          {t('linkedTitle')}
        </Heading>
        <p className="mt-1 mb-0 text-[13px] leading-[1.35] text-ink-3">{t('linkedDescription')}</p>
      </div>
      {actions.failure !== null && <LinkFailureAlert failure={actions.failure} />}
      <ul className="m-0 flex list-none flex-col p-0">
        {rows.map(({ provider, identity }) => (
          <li
            key={provider}
            className="flex items-center gap-3.5 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0"
          >
            <span
              aria-hidden="true"
              className="grid size-10 flex-none place-items-center rounded-[10px] bg-sunken inset-ring inset-ring-line"
            >
              <ProviderLogo provider={provider} size={20} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2 font-semibold">
                {name(provider)}
                {provider === 'microsoft' && (
                  <span className="text-[13px] font-normal text-ink-3">{t('uqacAccount')}</span>
                )}
              </span>
              <span className="min-w-0 text-[13px] text-ink-3">
                {identity === null ? (
                  t('notLinked')
                ) : (
                  <>
                    {t('linked')}
                    {identity.email !== null && (
                      <>
                        {' · '}
                        <span className="font-mono text-[12.5px] break-all">{identity.email}</span>
                      </>
                    )}
                  </>
                )}
              </span>
            </span>
            <LinkButton
              linked={identity !== null}
              disabled={actions.pending}
              onClick={() => {
                if (identity === null) {
                  actions.link(provider)
                } else {
                  actions.unlink(provider)
                }
              }}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
