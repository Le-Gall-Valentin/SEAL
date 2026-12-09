import type { OAuthProviderId } from '../model/oauthProvider'

interface ProviderLogoProps {
  readonly provider: OAuthProviderId
  readonly size: number
}

/**
 * ADR 0033 : logos officiels, à la place des emplacements « G » et « GH » de la maquette. Le « G » de Google reprend
 * les tracés du bouton de sa bibliothèque de connexion (accounts.google.com/gsi/client) ; la marque de GitHub, l'icône
 * mark-github des Octicons de GitHub, en currentColor pour le thème sombre ; les quatre carrés de Microsoft (AUTH-34).
 * Décoratifs : le nom suit en texte.
 */
export function ProviderLogo({ provider, size }: ProviderLogoProps) {
  switch (provider) {
    case 'microsoft':
      // AUTH-34 : les quatre carrés du logo de Microsoft, à la place de l'emplacement « MS » (ADR 0033).
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 21 21"
          aria-hidden="true"
          className="flex-none"
        >
          <path fill="#F25022" d="M0 0h10v10H0z" />
          <path fill="#7FBA00" d="M11 0h10v10H11z" />
          <path fill="#00A4EF" d="M0 11h10v10H0z" />
          <path fill="#FFB900" d="M11 11h10v10H11z" />
        </svg>
      )
    case 'google':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 48 48"
          aria-hidden="true"
          className="flex-none"
        >
          <path
            fill="#4285F4"
            d="M45.12 24.5c0-1.56-.14-3.06-.4-4.5H24v8.51h11.84c-.51 2.75-2.06 5.08-4.39 6.64v5.52h7.11c4.16-3.83 6.56-9.47 6.56-16.17z"
          />
          <path
            fill="#34A853"
            d="M24 46c5.94 0 10.92-1.97 14.56-5.33l-7.11-5.52c-1.97 1.32-4.49 2.1-7.45 2.1-5.73 0-10.58-3.87-12.31-9.07H4.34v5.7C7.96 41.07 15.4 46 24 46z"
          />
          <path
            fill="#FBBC05"
            d="M11.69 28.18C11.25 26.86 11 25.45 11 24s.25-2.86.69-4.18v-5.7H4.34C2.85 17.09 2 20.45 2 24c0 3.55.85 6.91 2.34 9.88l7.35-5.7z"
          />
          <path
            fill="#EA4335"
            d="M24 10.75c3.23 0 6.13 1.11 8.41 3.29l6.31-6.31C34.91 4.18 29.93 2 24 2 15.4 2 7.96 6.93 4.34 14.12l7.35 5.7c1.73-5.2 6.58-9.07 12.31-9.07z"
          />
        </svg>
      )
    case 'github':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          fill="currentColor"
          aria-hidden="true"
          className="flex-none"
        >
          <path d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656" />
        </svg>
      )
  }
}
