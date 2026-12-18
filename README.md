# Projet: Application Web de Messagerie Sécurisée

**SEAL** (*Secure Encrypted Authenticated Link*) est une messagerie web chiffrée de bout en bout :
chaque message est signé en Ed25519 et chiffré en AES-256-GCM avec une clé à usage unique,
encapsulée par HPKE pour chaque destinataire. Le serveur authentifie, certifie les clés et relaie
des enveloppes qu'il ne peut pas lire.

Projet de session du cours 8INF138, Sécurité des réseaux et du Web (UQAC, automne 2026).

## Auteurs

- LEGV17030400, Le Gall, Valentin
- GIRB04080500, Girard, Benoit

## Compatibilité

- Java – 25 (Temurin 25 LTS), Spring Boot 4.1
- TypeScript – 6.0, React 19, sur Node.js 24 LTS
- PostgreSQL – 18
- Docker – Engine 24 ou plus récent, avec Compose v2
- Navigateurs – Chrome 137, Firefox 129 ou Safari 17 au minimum (Ed25519 et X25519 dans WebCrypto)

## Utilisation

### Prérequis

Pour lancer SEAL, seuls Docker et mkcert sont nécessaires :

| Outil | Rôle | Installation |
| --- | --- | --- |
| Docker avec Compose v2 | Construit et lance SEAL, PostgreSQL et Mailpit | [docs.docker.com/get-docker](https://docs.docker.com/get-docker/) |
| mkcert | Crée une autorité locale et le certificat HTTPS de `localhost` | Linux : `sudo apt install mkcert libnss3-tools` ; macOS : `brew install mkcert nss` ; Windows : `choco install mkcert` ([autres méthodes](https://github.com/FiloSottile/mkcert#installation)) |

Aucune dépendance n'est à installer à la main : l'image Docker compile le client et le serveur.

### Lancement

Depuis le dossier `chat/src` :

```bash
./scripts/gen-certs.sh
docker compose up --build
```

Sous Windows, dans PowerShell (script non testé, faute d'environnement Windows dans l'équipe) :

```powershell
powershell -ExecutionPolicy Bypass -File scripts\gen-certs.ps1
docker compose up --build
```

`gen-certs` installe l'autorité locale de mkcert (une demande de mot de passe administrateur est
possible), crée le certificat dans `certs/`, puis crée `.env` et y génère les secrets. Sous Linux,
il crée au besoin la base de certificats de Chrome (`~/.pki/nssdb`). Si le navigateur était ouvert,
redémarrez-le pour qu'il reconnaisse le certificat. Le premier lancement télécharge les images et
compile SEAL, ce qui prend quelques minutes. L'application se connecte à la base sous un rôle limité aux
données (`SEAL_DB_APP_PASSWORD`) ; seules les migrations utilisent le rôle propriétaire. Après une mise à
jour qui ajoute un secret, relancez `gen-certs` : il complète un `.env` existant sans toucher aux valeurs
déjà présentes.

Ouvrez ensuite :

- SEAL : <https://localhost:8443>, qui s'ouvre sur l'écran de connexion ; « Créer un compte » mène à
  l'inscription ;
- les courriels envoyés par SEAL, capturés par Mailpit : <http://localhost:8025>, où arrivent le code de
  vérification du courriel et le lien de réinitialisation du mot de passe.

À la première connexion d'un compte, SEAL affiche sa clé de récupération (8 groupes de 4 caractères) et la fait
confirmer avant de générer et de publier les clés (KEY-02, KEY-30). Notez-la : sur un nouveau navigateur, ou après
avoir effacé les données du site, c'est elle qui restaure les clés du compte (KEY-33), et SEAL ne peut pas la retrouver.

Pour arrêter SEAL : `docker compose down`. Pour effacer aussi la base et les données :
`docker compose down -v`.

Au premier démarrage, SEAL génère la clé de son Autorité de certification dans le volume `app-data`
(`/data/ca`) et écrit son empreinte dans le journal : `docker compose logs app | grep Autorité`. Chaque
utilisateur peut la comparer à la ligne « Autorité SEAL » de Paramètres › Sécurité (KEY-10). Ce volume
est à sauvegarder : `docker compose down -v` l'efface aussi, et une nouvelle Autorité rend invalides tous les
certificats déjà émis.

Chaque navigateur épingle la clé de l'Autorité au premier usage (KEY-11). Après une nouvelle Autorité
(`docker compose down -v`, ou volume `app-data` perdu), un navigateur déjà venu se bloque donc sur « Autorité SEAL
modifiée » : c'est voulu, une autre clé pouvant être celle d'un attaquant. Pour repartir en local, effacez les données
du site `https://localhost:8443` dans ce navigateur (dans Chrome : outils de développement, onglet Application,
« Clear site data »). Cela efface aussi le trousseau du navigateur : la connexion suivante demande la clé de
récupération du compte, ou un nouveau compte si la base a été effacée.

Le fichier `.env` est à sauvegarder lui aussi : il porte le poivre des mots de passe (`SEAL_PASSWORD_PEPPER`,
ADR 0026), gardé hors de la base. Sans lui, aucun mot de passe enregistré ne se vérifie plus, et chaque compte
devrait passer par « mot de passe oublié ». Il porte aussi la clé serveur `SEAL_DATA_KEY` (ADR 0055), qui chiffre
les secrets TOTP : sans elle, aucun code TOTP ne se vérifie plus, et la double authentification ne s'ouvre plus que
par un code de secours.

### Connexion avec Google, GitHub et Microsoft

La connexion par un fournisseur est facultative. Sans application OAuth, SEAL démarre normalement et masque le bouton
du fournisseur (OPS-03). Pour l'activer, créez l'application chez le fournisseur, renseignez son identifiant et son
secret dans `.env`, puis relancez `docker compose up --build`.

- **Google** : Google Cloud Console, « API et services ». Configurez d'abord l'écran de consentement OAuth (type
  « Externe ») et, tant que l'application n'est pas publiée, ajoutez-y les comptes de démonstration comme utilisateurs
  de test. Puis « Identifiants », « ID client OAuth », type « Application Web » :
  - URI de redirection autorisée : `https://localhost:8443/login/oauth2/code/google` ;
  - variables : `SEAL_OAUTH_GOOGLE_CLIENT_ID` et `SEAL_OAUTH_GOOGLE_CLIENT_SECRET`.
- **GitHub** : Settings, « Developer settings », « OAuth Apps », « New OAuth App » :
  - Homepage URL : `https://localhost:8443` ;
  - Authorization callback URL : `https://localhost:8443/login/oauth2/code/github` ;
  - variables : `SEAL_OAUTH_GITHUB_CLIENT_ID` et `SEAL_OAUTH_GITHUB_CLIENT_SECRET`.
- **Microsoft** : portail Azure, « Microsoft Entra ID », « Inscriptions d'applications », « Nouvelle inscription » :
  - types de comptes : « Comptes dans un annuaire organisationnel et comptes Microsoft personnels » (multi-locataire,
    AUTH-34) ; le locataire de l'UQAC peut bloquer le consentement, prévoyez un compte Microsoft personnel ;
  - URI de redirection, plateforme « Web » : `https://localhost:8443/login/oauth2/code/microsoft` ;
  - « Certificats et secrets », « Nouveau secret client » ;
  - variables : `SEAL_OAUTH_MICROSOFT_CLIENT_ID` (ID d'application) et `SEAL_OAUTH_MICROSOFT_CLIENT_SECRET` (valeur
    du secret). Le courriel que donne Microsoft n'est jamais tenu pour vérifié : SEAL envoie son propre code.

Renseignez les deux valeurs d'un fournisseur, ou aucune. Une seule arrête le démarrage, avec un message qui nomme la
variable manquante.

Le compte SEAL est lié au compte du fournisseur, jamais à son courriel. À la première connexion, SEAL fait choisir
l'identifiant, puis crée le compte. Si le courriel vérifié du fournisseur appartient déjà à un compte SEAL, aucune
liaison n'est faite : connectez-vous par votre méthode habituelle (AUTH-33), puis liez le fournisseur depuis les
paramètres (ACC-04).

### Démonstration

#### Comptes de démonstration

`gen-certs` active le semis (`SEAL_SEED_DEMO=true` dans `.env`) : au démarrage, SEAL crée trois comptes actifs, déjà
amis entre eux (OPS-04). Leur mot de passe commun, tiré au hasard, est celui de `SEAL_SEED_DEMO_PASSWORD` dans
`src/.env`.

| Personne | Nom affiché | Identifiant | Courriel |
| --- | --- | --- | --- |
| Alice | Alice Martin | `alice` | `alice@seal.test` |
| Bob | Bob Gagnon | `bob` | `bob@seal.test` |
| Carole | Carole Roy | `carole` | `carole@seal.test` |

Le serveur ne crée aucune clé : chacun se connecte dans **son propre navigateur** (par exemple Chrome, Firefox et un
second profil de Chrome), et ses clés naissent à cette première connexion, avec sa clé de récupération à noter et
confirmer. Deux fenêtres d'un même profil partagent les clés. Un compte déjà présent est gardé tel quel, avec ses
amitiés et ses blocages : un redémarrage ne défait rien de la démonstration. Le semis n'agit qu'en profil `demo` ; en
profil `prod`, `SEAL_SEED_DEMO=true` empêche le démarrage.

Sans semis (`SEAL_SEED_DEMO=false`), créez les comptes à la main : « Créer un compte », code de vérification lu dans
Mailpit (<http://localhost:8025>), qui capture tous les courriels, puis clé de récupération notée et confirmée. Une
même adresse IP crée au plus 5 comptes par heure (limite de débit) ; `docker compose restart app` remet ce compteur à
zéro.

#### Scénario pas à pas

L'ordre est celui de `e2e/demo.spec.ts` : les attaques en base passent avant le changement de clé de Bob, qui donne à
Bob un nouveau certificat. Les manipulations en base se font depuis `chat/src`, dans
`docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'`, comme le ferait un serveur compromis ;
les requêtes numérotées sont plus bas.

1. **Amitiés.** Les comptes semés sont déjà amis. Créés à la main, Alice, dans Amis, invite `bob` puis `carole` ;
   chacun accepte dans l'onglet Invitations.
2. **Directe scellée.** Alice ouvre la conversation avec Bob depuis Amis et écrit ; chez Bob, le message arrive sans
   recharger, avec le sceau « Signature vérifiée ». Bob répond.
3. **Groupe à trois.** Alice, « Nouvelle conversation », « Groupe », nomme le groupe « Raquette à trois » et ajoute Bob
   et Carole ; son message arrive scellé chez les deux.
4. **Altération en base.** Requête 1 : un octet du chiffré du premier message d'Alice change. Bob recharge sa
   conversation avec Alice : « Message altéré — contenu masqué » ; sa réponse reste scellée.
5. **Certificat falsifié.** Requête 2 : un octet de la signature de l'Autorité sur le certificat de Bob change, sa
   clé reste la sienne. Alice recharge sa conversation avec Bob : la réponse de Bob devient « Signature invalide —
   contenu masqué », et si elle écrit, « Clé indisponible : un membre n’a pas de clé utilisable pour l’instant. ».
   Requête 2 une seconde fois pour revenir.
6. **Substitution de clé.** Requête 3 : dans le certificat de Bob, sa clé d'identité devient celle de Carole. Alice
   recharge : mêmes refus qu'à l'étape 5. Bob recharge : « Identité SEAL modifiée ». Requête 4 pour revenir.
7. **Certificat hors du journal.** Requête 6 : la ligne du certificat de Bob sort du journal de transparence et les
   suivantes se resserrent, comme s'il avait été émis sans y être inscrit ; elle affiche l'index retiré. Bob
   recharge : « Certificat hors du journal de transparence », SEAL est bloqué. Le journal a raccourci : toute page
   ouverte qui le relit (Alice, Carole, au retour sur l'onglet) se bloque aussi. Requête 7, avec cet index, pour
   remettre la ligne, puis Alice, Bob et Carole rechargent.
8. **Empreintes.** Alice clique sur la pastille de clé de Bob, compare les 16 blocs avec ceux de Bob (Paramètres ›
   Sécurité, « Mes clés »), puis « Marquer comme vérifiée ».
9. **Changement de clé.** Bob se connecte dans un navigateur neuf. Sous « Clé de récupération perdue ? », il choisit
   « Réinitialiser mon identité… », confirme par « Réinitialiser », puis note et confirme sa nouvelle clé de
   récupération. Alice veut lui écrire : l'envoi est refusé, « La clé de Bob a changé : acceptez-la avant d’écrire. »,
   le texte reste dans le champ. Elle compare les nouveaux blocs, « Marquer comme vérifiée », et le message part.
10. **Écoute réseau.** `SELECT envelope FROM messages;` : la base ne contient que du chiffré.
11. **Membre fantôme.** Carole quitte « Raquette à trois » (« Infos du groupe », « Quitter le groupe »), puis la
    requête 5 la remet dans le groupe sans opération signée. Alice recharge le groupe : « Intégrité du groupe
    compromise », envoi bloqué.

#### Scénarios d'attaque (CDC, section 16.1)

Chaque scénario a son test automatique, lancé par la CI.

| Attaque | Mise en scène | Résultat attendu | Test |
| --- | --- | --- | --- |
| Écoute réseau | Capture Wireshark sur l'interface locale, port 8443, puis `SELECT envelope FROM messages;` | Seul TLS 1.3 circule ; la base ne contient que du chiffré | Étape CI « TLS 1.3 seul » ; `e2e/demo.spec.ts` « 16.1 Écoute réseau » |
| Altération en base | Requête 1, puis Bob recharge la conversation | « Message altéré — contenu masqué » | `e2e/demo.spec.ts` « 16.1 Altération en base » |
| Rejeu | Renvoyer une enveloppe déjà acceptée sur la WebSocket | `DUPLICATE_MESSAGE` ; le client l'ignore de toute façon | `MessagesWebSocketIT` « 16.1 Rejeu, IDOR » |
| Certificat falsifié | Requête 2, puis Alice recharge ; requête 2 de nouveau pour revenir | « Signature invalide — contenu masqué » ; « Clé indisponible : un membre n’a pas de clé utilisable pour l’instant. » à l'envoi | `e2e/demo.spec.ts` « 16.1 Certificat falsifié » |
| Substitution de clé par le serveur | Requête 3, puis Alice et Bob rechargent ; requête 4 pour revenir | Chez Alice, les refus du certificat falsifié ; chez Bob, « Identité SEAL modifiée » | `e2e/demo.spec.ts` « 16.1 Substitution de clé » et « KEY-52, KEY-34, KEY-51 » |
| Certificat émis hors du journal (P2) | Requête 6, puis Bob recharge ; requête 7, puis toutes les pages rechargent | Chez Bob, « Certificat hors du journal de transparence », SEAL bloqué | `e2e/demo.spec.ts` « 16.1 Certificat émis hors du journal » ; `TransparencyLogIT` |
| Membre fantôme | Carole quitte le groupe, puis requête 5 | « Intégrité du groupe compromise », envoi bloqué | `e2e/settings.spec.ts` « GRP-13, 16.1 Membre fantôme » |
| XSS stockée | Envoyer `<img src=x onerror=alert(1)>` | Affiché comme texte ; la CSP bloquerait tout script | `e2e/settings.spec.ts` « SEC-02 » ; `e2e/csp.spec.ts` |
| CSRF | Formulaire POST depuis une autre origine | 403 | `CsrfIT` « Attaque CSRF (16.1) » |
| Détournement de WebSocket | Ouvrir `/ws` depuis une autre origine | Poignée de main refusée (403) | `WebSocketHandshakeIT` « TRN-11, 16.1 » |
| Force brute | Six connexions échouées | 429 | `LoginIT` « AUTH-22 » |
| IDOR | Lire les messages d'une conversation dont on n'est pas membre | 404 | `MessagesWebSocketIT` « 16.1 Rejeu, IDOR » ; un test 401, 403 et 404 par point d'API |
| Fixation de session | Comparer l'identifiant de session avant et après connexion | Différent | `LoginIT` « AUTH-20 » ; `SessionMigrationAttackIT` |
| Non-répudiation | Exporter une preuve (sceau d'un message, carte « Message scellé », « Exporter une preuve ») et la passer à `python3 src/protocol/tools/verify_proof.py`, puis la modifier | Valide, puis invalide | `e2e/settings.spec.ts` « NR-04, NR-06, NR-07 » ; `protocol/tools/test_verify_proof.py` |

Requêtes en base, à coller dans `psql` :

```sql
-- 1. Altération : le premier caractère base64url du chiffré du premier message d'Alice devient le suivant de
--    l'alphabet, soit un octet modifié.
UPDATE messages SET envelope = jsonb_set(envelope, '{ciphertext}', to_jsonb(
  translate(left(envelope->>'ciphertext', 1),
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',
    'BCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_A')
  || substr(envelope->>'ciphertext', 2)))
WHERE id = (SELECT m.id FROM messages m JOIN users u ON u.id = m.sender_id
            WHERE u.username = 'alice' ORDER BY m.server_received_at LIMIT 1);

-- 2. Certificat falsifié : le premier octet de la signature de l'Autorité sur le certificat de Bob change ; la même
--    requête, relancée, le rétablit.
UPDATE identity_certificates SET signature = set_byte(signature, 0, get_byte(signature, 0) # 1)
WHERE user_id = (SELECT id FROM users WHERE username = 'bob') AND revoked_at IS NULL;

-- 3. Substitution : la clé d'identité de Bob, dans son certificat, devient celle de Carole.
UPDATE identity_certificates
SET cert_bytes = overlay(cert_bytes PLACING (SELECT ik_public FROM identity_certificates
    WHERE user_id = (SELECT id FROM users WHERE username = 'carole') AND revoked_at IS NULL)
  FROM position(ik_public IN cert_bytes) FOR 32)
WHERE user_id = (SELECT id FROM users WHERE username = 'bob') AND revoked_at IS NULL;

-- 4. Retour au certificat de Bob.
UPDATE identity_certificates
SET cert_bytes = overlay(cert_bytes PLACING ik_public FROM position((SELECT ik_public FROM identity_certificates
    WHERE user_id = (SELECT id FROM users WHERE username = 'carole') AND revoked_at IS NULL) IN cert_bytes) FOR 32)
WHERE user_id = (SELECT id FROM users WHERE username = 'bob') AND revoked_at IS NULL;

-- 5. Membre fantôme : Carole, partie, est remise dans « Raquette à trois » sans opération signée.
UPDATE conversation_members SET left_at = NULL, left_seq = NULL,
  last_read_seq = (SELECT coalesce(max(server_seq), 0) FROM messages WHERE conversation_id = conversation_members.conversation_id)
WHERE conversation_id IN (SELECT id FROM conversations WHERE name = 'Raquette à trois')
  AND user_id = (SELECT id FROM users WHERE username = 'carole');
UPDATE membership_periods SET left_seq = NULL
WHERE conversation_id IN (SELECT id FROM conversations WHERE name = 'Raquette à trois')
  AND user_id = (SELECT id FROM users WHERE username = 'carole');

-- 6. Certificat hors du journal : la ligne du certificat de Bob sort du journal de transparence et les suivantes se
--    resserrent (un journal troué, le serveur refuse de le signer) ; l'index retiré s'affiche. Le propriétaire de la
--    base le peut, pas le rôle seal_app de l'application.
DO $$
DECLARE removed bigint;
BEGIN
  DELETE FROM transparency_log
  WHERE serial = (SELECT serial FROM identity_certificates
                  WHERE user_id = (SELECT id FROM users WHERE username = 'bob') AND revoked_at IS NULL)
  RETURNING leaf_index INTO removed;
  UPDATE transparency_log SET leaf_index = leaf_index + 1000000000 WHERE leaf_index > removed;
  UPDATE transparency_log SET leaf_index = leaf_index - 1000000001 WHERE leaf_index > 1000000000;
  RAISE NOTICE 'index retiré : %', removed;
END $$;

-- 7. Retour : les lignes se décalent et celle de Bob revient à son index (remplacez 12 par celui de la requête 6).
DO $$
DECLARE removed bigint := 12;
BEGIN
  UPDATE transparency_log SET leaf_index = leaf_index + 1000000001 WHERE leaf_index >= removed;
  UPDATE transparency_log SET leaf_index = leaf_index - 1000000000 WHERE leaf_index > 1000000000;
  INSERT INTO transparency_log (leaf_index, serial, leaf_hash, appended_at)
  SELECT removed, serial, sha256('\x00'::bytea || cert_bytes), now() FROM identity_certificates
  WHERE user_id = (SELECT id FROM users WHERE username = 'bob') AND revoked_at IS NULL;
END $$;
```

Le modèle de menace complet, avec les mesures et leurs preuves, est dans `src/docs/THREAT_MODEL.md`.

## Exigences bonus (P2)

- Réalisées : journal de sécurité consultable (ACC-08), purge quotidienne (DATA-06), comptes de démonstration
  (OPS-04), scan OWASP ZAP (QA-09), QR de l'empreinte lu par la caméra (KEY-53), journal de transparence des
  certificats en arbre de Merkle, où chaque client vérifie le sien (KEY-15), chiffrement hybride post-quantique
  X-Wing des messages, signatures maintenues en Ed25519 (MSG-50, MSG-51), et TLS 1.3 avec l'échange hybride
  X25519MLKEM768 (TRN-04).
- Non réalisée : l'export du certificat au format X.509 (KEY-16), faute de demande de l'enseignant.

## Développement

Il faut JDK 25 et Node.js 24 LTS (`sdk env` et `nvm use` lisent `.sdkmanrc` et `.nvmrc`).

| Tâche | Dossier | Commande |
| --- | --- | --- |
| Serveur, avec un PostgreSQL jetable (Testcontainers) et, sans `SEAL_PASSWORD_PEPPER` ni `SEAL_DATA_KEY`, un poivre et une clé jetables | `src/server` | `./mvnw spring-boot:test-run` |
| Client, sur <https://localhost:5173>, relayé vers le serveur | `src/client` | `npm ci`, puis `npm run dev` |
| Navigateur des tests du client et de bout en bout, une fois après `npm ci` | `src/client` | `npx playwright install --with-deps --only-shell chromium` (sans `--with-deps` sur macOS et Windows) |
| Tests, formatage, analyse statique et couverture du serveur | `src/server` | `./mvnw verify` |
| Typage, lint, formatage et tests du client | `src/client` | `npm run lint && npm test` |
| Spécification OpenAPI de `/api/v1` (API-03) : servie en développement sur `/v3/api-docs` à une session complète, versionnée dans `src/protocol/openapi.json`, comparée aux schémas Zod du client par leurs tests de contrat ; à régénérer après un changement d'API | `src/server` | `./mvnw verify -Dit.test=OpenApiContractIT -Dopenapi.write=true` |
| Tests de bout en bout, SEAL lancé par docker compose ; l'un d'eux lance le vérificateur de preuve, qui demande Python 3.12 et `cryptography` (`python3 -m pip install --require-hashes --no-deps -r src/protocol/tools/requirements.txt`, dans un environnement virtuel au besoin, désigné alors par `SEAL_PYTHON`) | `src/client` | `npx playwright test` |
| Démonstration à trois comptes (QA-06), attaques de la section 16.1 et parcours d'un ancien membre retiré puis réinitialisé (deux comptes), à part : la suite par défaut crée déjà 5 comptes, la limite d'inscription par IP | `src/client` | `docker compose restart app` (depuis `src`), puis `npm run e2e:demo` (Windows, PowerShell : `$env:SEAL_DEMO='1'; npx playwright test`) |
| Scan passif de base d'OWASP ZAP (QA-09), SEAL lancé par docker compose ; les exceptions justifiées sont dans `src/.zap/rules.tsv`, et le dossier de travail, temporaire, est ouvert en écriture à l'utilisateur `zap` de l'image | `src` | `zap="$(mktemp -d)" && cp .zap/rules.tsv "$zap" && chmod -R a+rwX "$zap" && docker run --rm --network host -v "$zap:/zap/wrk" ghcr.io/zaproxy/zaproxy@sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c zap-baseline.py -t https://localhost:8443 -c rules.tsv -z "-config rules.cookie.ignorelist=XSRF-TOKEN"` |
| Archive de remise `projet.zip` | `src` | `./scripts/package.sh` (Windows, non testé : `scripts\package.ps1`) |

Le parcours OAuth (Google, GitHub, Microsoft) se teste avec SEAL lancé par docker compose : le fournisseur revient sur
`https://localhost:8443`, l'adresse de `seal.origin`, où le serveur de développement (`./mvnw spring-boot:test-run`)
ne sert pas le client.

Le serveur et les tests d'intégration ont besoin de Docker (Testcontainers), et le serveur en
développement des certificats de `src/certs`. Lancé depuis `src/server`, il range la clé de son Autorité dans
`src/data/ca`, hors de Git et de `projet.zip` ; les tests, dans `src/server/target/test-data`.
