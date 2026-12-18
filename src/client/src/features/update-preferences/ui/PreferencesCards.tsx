import { type ReactNode, useId } from 'react'
import { useMessages } from '@/shared/i18n'
import type { Preferences } from '@/entities/preferences'
import { requestNotificationPermission, type SettingsFailure } from '@/shared/lib'
import { FailureAlert, LoadErrorState, SegmentedControl, Switch } from '@/shared/ui'
import { preferencesMessages } from '../i18n'
import { useUpdatePreferences } from '../model/useUpdatePreferences'
import { ComfortableIcon, CompactIcon, MonitorIcon, MoonIcon, SunIcon } from './icons'

interface PreferencesCardsProps {
  readonly headingLevel: 2 | 3
}

/**
 * ACC-05, Parametres-Telephone-Preferences : cartes Apparence, Messages et Notifications. Chaque choix s'applique et
 * s'enregistre aussitôt (ADR 0056, décision 3).
 */
export function PreferencesCards({ headingLevel }: PreferencesCardsProps) {
  const { preferences, loadFailed, retry, change, failure } = useUpdatePreferences()
  // Échec fermé : tant que les préférences ne sont pas lues, rien n'est réglable (aucun défaut n'est enregistré).
  if (preferences === undefined) {
    return loadFailed ? (
      <LoadErrorState heading={headingLevel === 2 ? 'h2' : 'h3'} onRetry={retry} />
    ) : null
  }
  return (
    <LoadedPreferencesCards
      headingLevel={headingLevel}
      preferences={preferences}
      change={change}
      failure={failure}
    />
  )
}

interface LoadedPreferencesCardsProps extends PreferencesCardsProps {
  readonly preferences: Preferences
  readonly change: (patch: Partial<Preferences>) => void
  readonly failure: SettingsFailure | null
}

function LoadedPreferencesCards({
  headingLevel,
  preferences,
  change,
  failure,
}: LoadedPreferencesCardsProps) {
  const t = useMessages(preferencesMessages)
  const sendHelpId = useId()
  const previewHelpId = useId()
  const { notifications } = preferences

  const enableDesktop = async (desktop: boolean) => {
    // Le navigateur décide : un refus laisse la préférence coupée.
    if (desktop && !(await requestNotificationPermission())) {
      return
    }
    change({ notifications: { ...notifications, desktop } })
  }

  return (
    <div className="flex flex-col gap-3.5 sm:gap-4 lg:gap-5">
      {failure !== null && <FailureAlert failure={failure} />}
      <Card title={t('appearance')} headingLevel={headingLevel}>
        <SegmentedControl
          label={t('theme')}
          value={preferences.theme}
          onChange={(theme) => {
            change({ theme })
          }}
          options={[
            { value: 'light', label: withIcon(<SunIcon />, t('light')), name: t('light') },
            { value: 'dark', label: withIcon(<MoonIcon />, t('dark')), name: t('dark') },
            { value: 'system', label: withIcon(<MonitorIcon />, t('system')), name: t('system') },
          ]}
        />
        <SegmentedControl
          label={t('language')}
          value={preferences.language}
          onChange={(language) => {
            change({ language })
          }}
          options={[
            { value: 'fr', label: 'Français', lang: 'fr' },
            { value: 'en', label: 'English', lang: 'en' },
          ]}
        />
        <SegmentedControl
          label={t('textSize')}
          value={preferences.textSize}
          onChange={(textSize) => {
            change({ textSize })
          }}
          options={[
            { value: 'small', label: t('small'), textClassName: 'text-[12.5px]' },
            { value: 'normal', label: t('normal'), textClassName: 'text-[14px]' },
            { value: 'large', label: t('large'), textClassName: 'text-[16px]' },
          ]}
        />
        <SegmentedControl
          label={t('density')}
          value={preferences.density}
          onChange={(density) => {
            change({ density })
          }}
          options={[
            {
              value: 'comfortable',
              label: withIcon(<ComfortableIcon />, t('comfortable')),
              name: t('comfortable'),
            },
            {
              value: 'compact',
              label: withIcon(<CompactIcon />, t('compact')),
              name: t('compact'),
            },
          ]}
        />
      </Card>
      <Card title={t('messages')} headingLevel={headingLevel}>
        <div className="flex flex-col gap-1.5">
          <SegmentedControl
            label={t('sendWith')}
            value={preferences.sendWith}
            describedBy={sendHelpId}
            onChange={(sendWith) => {
              change({ sendWith })
            }}
            options={[
              { value: 'enter', label: t('enter') },
              { value: 'ctrlEnter', label: t('ctrlEnter') },
            ]}
          />
          <span id={sendHelpId} className="text-[13px] leading-[1.4] text-ink-3">
            {t(preferences.sendWith === 'ctrlEnter' ? 'sendHelpCtrl' : 'sendHelp')}
          </span>
        </div>
        <SegmentedControl
          label={t('timeFormat')}
          value={preferences.timeFormat}
          onChange={(timeFormat) => {
            change({ timeFormat })
          }}
          options={[
            { value: 'h24', label: withSample(t('h24'), '14:32') },
            { value: 'h12', label: withSample(t('h12'), '2:32 PM') },
          ]}
        />
      </Card>
      <Card title={t('notifications')} headingLevel={headingLevel}>
        <Switch
          label={t('desktop')}
          description={t('desktopHelp')}
          checked={notifications.desktop}
          onChange={(desktop) => void enableDesktop(desktop)}
        />
        <div className="border-t border-line pt-3">
          <Switch
            label={t('sound')}
            checked={notifications.sound}
            onChange={(sound) => {
              change({ notifications: { ...notifications, sound } })
            }}
          />
        </div>
        <div className="flex flex-col gap-1.5 border-t border-line pt-3">
          <SegmentedControl
            label={t('preview')}
            value={notifications.preview ? 'show' : 'hide'}
            describedBy={previewHelpId}
            onChange={(choice) => {
              change({ notifications: { ...notifications, preview: choice === 'show' } })
            }}
            options={[
              { value: 'show', label: t('show') },
              { value: 'hide', label: t('hide') },
            ]}
          />
          <span id={previewHelpId} className="text-[13px] leading-[1.4] text-ink-3">
            {t('previewHelp')}
          </span>
          {!notifications.preview && (
            <HiddenPreviewSample brand={t('brand')} now={t('now')} text={t('newMessage')} />
          )}
        </div>
      </Card>
    </div>
  )
}

/** L'exemple de la maquette Parametres-Telephone-Preferences : une notification dont l'aperçu est masqué. */
function HiddenPreviewSample({
  brand,
  now,
  text,
}: {
  readonly brand: string
  readonly now: string
  readonly text: string
}) {
  return (
    <figure className="m-0 mt-1.5 flex items-center gap-2.5 rounded-[14px] bg-sunken px-3 py-2.5 inset-ring inset-ring-line">
      <img src="/favicon.svg" alt="" width={32} height={32} className="flex-none" />
      <figcaption className="flex min-w-0 flex-1 flex-col gap-px">
        <span className="flex items-baseline gap-2">
          <span className="flex-1 text-[13px] font-bold">{brand}</span>
          <span className="text-[12px] text-ink-3">{now}</span>
        </span>
        <span className="text-[14px] text-ink-2">{text}</span>
      </figcaption>
    </figure>
  )
}

function withIcon(icon: ReactNode, label: string) {
  return (
    <>
      {icon}
      {label}
    </>
  )
}

function withSample(label: string, sample: string) {
  return (
    <span className="inline-flex items-center gap-2">
      {label}
      <span className="font-mono text-[12px] font-normal text-ink-3">{sample}</span>
    </span>
  )
}

function Card({
  title,
  headingLevel,
  children,
}: {
  readonly title: string
  readonly headingLevel: 2 | 3
  readonly children: ReactNode
}) {
  const id = useId()
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3.5 rounded-[18px] bg-surface p-4 inset-ring inset-ring-line sm:p-5"
    >
      <Heading id={id} className="m-0 text-[16px] font-bold">
        {title}
      </Heading>
      {children}
    </section>
  )
}
