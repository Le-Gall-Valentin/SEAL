import { LogoutButton } from '@/features/logout'
import { StateCard, StatePage } from '@/shared/ui'

/**
 * KEY-11, KEY-15, KEY-33 : SEAL bloqué, sans autre issue que la déconnexion, pour ne pas laisser la session ouverte
 * derrière le blocage (ADR 0027 point 1, ADR 0029 point 5, ADR 0059 décision 7). Chaque page n'apporte que ses textes.
 */
export function BlockedPage({ title, text }: { readonly title: string; readonly text: string }) {
  return (
    <StatePage>
      <StateCard
        heading="h1"
        title={title}
        text={text}
        actions={<LogoutButton variant="outlined" />}
      />
    </StatePage>
  )
}
