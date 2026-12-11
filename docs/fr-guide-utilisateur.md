# QRShare — Guide utilisateur

## Qu'est-ce que QRShare ?

QRShare est une application web qui permet de :

1. **Scanner un QR code** avec la caméra, depuis un fichier ou depuis une image collée
2. **Créer un QR code** à partir d'un texte ou d'une adresse web
3. **Partager un fichier ou du texte** vers n'importe quelle application via le dialogue de partage natif
4. **Envoyer un fichier ou du texte** à un autre appareil via des QR codes animés (sans connexion internet)
5. **Envoyer un fichier ou du texte** en pair-à-pair via WebRTC (avec connexion internet)
6. **Envoyer un texte court ou un petit fichier** sous forme de son, du haut-parleur au microphone (Audio — Expérimental, sans internet ni caméra)

L'application fonctionne directement dans votre navigateur, sans rien installer. Elle est accessible à l'adresse :
**https://s-celles.github.io/QRShare/**

```mermaid
flowchart TD
    Accueil[Page d'accueil]
    Accueil --> Scanner[Scanner un QR code]
    Accueil --> Creer[Créer un QR code]
    Accueil --> EnvPartage[Envoyer via Partage]
    Accueil --> EnvQR[Envoyer via QR]
    Accueil --> RecQR[Recevoir via QR]
    Accueil --> EnvWR[Envoyer via WebRTC]
    Accueil --> RecWR[Recevoir via WebRTC]

    Scanner --> |URL détectée| Lien[Ouvrir le lien]
    Scanner --> |Texte détecté| Copier[Copier / Partager / Envoyer]
    Creer --> Telecharger[Télécharger PNG]
    Creer --> Partager[Partager / Envoyer via QR / WebRTC]
    EnvPartage --> |Dialogue natif| Apps[Autres applications]
    EnvQR --> |QR codes animés| RecQR
    EnvWR --> |Pair-à-pair| RecWR
```

---

## Page d'accueil

En ouvrant l'application, vous voyez deux sections :

### Outils QR (en haut)

Deux boutons pour les outils QR du quotidien :

- **Scanner un QR code** — Pour lire un QR code avec la caméra ou depuis une image
- **Créer un QR code** — Pour fabriquer votre propre QR code

### Transfert de fichiers (en bas)

Cinq boutons pour le transfert de fichiers entre appareils :

- **Envoyer (Partage)** — Partager des fichiers via le dialogue de partage natif (messagerie, e-mail, stockage cloud, etc.)
- **Envoyer (QR)** — Envoyer un fichier via des QR codes animés
- **Recevoir (QR)** — Recevoir un fichier en scannant les QR codes animés
- **Recevoir (WebRTC)** — Recevoir un fichier en pair-à-pair sur le réseau
- **Envoyer (WebRTC)** — Envoyer un fichier en pair-à-pair sur le réseau

Deux groupes expérimentaux suivent le groupe QR Code : **CIMBAR (Expérimental)**,
un code-barres couleur à haut débit, et **Audio (Expérimental)**, qui transfère
de petits contenus sous forme de son (voir *Transfert audio expérimental*
plus bas).

Le groupe WebRTC propose aussi le **Tableau de collage (expérimental)**, un
salon anonyme de textes et fichiers signés (voir *Tableau de collage
expérimental* plus bas).

---

## Scanner un QR code

1. Appuyez sur **Scanner un QR code**
2. Appuyez sur **Démarrer le scan** — votre navigateur vous demandera d'autoriser la caméra
3. Pointez la caméra vers un QR code
4. Le contenu s'affiche automatiquement :
   - Si c'est une adresse web, elle apparaît sous forme de lien cliquable
   - Sinon, le texte est affiché et vous pouvez le copier avec le bouton **Copier dans le presse-papiers**
5. Dès qu'un contenu est reçu, le scan s'arrête et la zone caméra disparaît

Pour lire une image enregistrée, appuyez sur **Choisir une image**. Pour une capture d’écran dans le presse-papiers, utilisez **Ctrl+V** (**⌘V** sur Mac) ou **Coller une image** si votre navigateur propose ce bouton. QRShare décode l’image sur votre appareil et affiche le même résultat qu’avec la caméra.

**Informations affichées pendant le scan** : nom de la caméra utilisée et résolution. Si vous avez plusieurs caméras, un menu déroulant permet de choisir laquelle utiliser.

### Codes de connexion par passkey (FIDO)

Quand vous vous connectez à un site sur un ordinateur avec une passkey conservée
sur votre téléphone, l'ordinateur affiche un QR code qui commence par `FIDO:/`.
QRShare le reconnaît et affiche une carte **Code de connexion par passkey** : si
l'ordinateur demande de se connecter ou de créer une passkey, et quand le code a
été créé (un avertissement apparaît s'il date de plus de cinq minutes et a très
probablement expiré).

QRShare ne peut pas vous connecter lui-même : une page web n'a pas accès aux
passkeys de votre téléphone. Scannez le code avec l'appareil photo ou le lecteur QR
du téléphone qui contient la passkey, à côté de l'ordinateur — le téléphone vérifie
par Bluetooth qu'il est proche. Là où le système gère ces codes (par exemple sur
Android), **Ouvrir avec cet appareil** le lui transmet.

Pour votre sécurité, QRShare ne propose ni copie, ni partage, ni envoi pour ces
codes : **ne transmettez jamais un code de passkey** à une autre personne ni à un
autre appareil.

---

## Créer un QR code

1. Appuyez sur **Créer un QR code**
2. Tapez votre texte ou collez une adresse web dans la zone de saisie
3. Le QR code se génère instantanément et se met à jour à chaque modification
4. Ajustez les paramètres si besoin :
   - **Modèle** — Choisissez entre **Texte brut**, **Réseau Wi-Fi** (`WIFI:S:...`) ou **Carte de contact** (**MECARD** compacte ou **vCard 3.0** standard).
   - **Correction d'erreur** — Niveau de correction d'erreur (L, M, Q ou H). Plus le niveau est élevé, plus le QR code résiste aux dégradations, mais moins il peut contenir de données.
   - **Version** — En mode Auto, l'application choisit la plus petite taille possible. En mode Manuel, vous choisissez une version de 1 (petit) à 40 (très grand).
5. Le compteur **Charge utile** indique combien d'octets votre texte occupe par rapport à la capacité maximale.
6. Pour un QR code Wi-Fi, vous pouvez cliquer sur **Imprimer la fiche Wi-Fi** pour afficher et imprimer une pancarte d'accès Wi-Fi propre et professionnelle.
7. Appuyez sur **Télécharger PNG** pour enregistrer le QR code comme image.

Si le texte est trop long pour la version et le niveau de correction choisis, un message d'erreur s'affiche.

### Découverte d'appareils sur le réseau local (Sans QR Code)

Sur l'écran d'accueil, QRShare affiche automatiquement la carte **"Appareils à proximité (Réseau local)"** dès que d'autres appareils connectés au même Wi-Fi/LAN ont QRShare ouvert :
- **Détection zéro scan** : Les appareils s'annoncent automatiquement via la signalisation WebRTC sans nécessiter de scanner de QR code.
- **Envoi direct** : Cliquez sur **Envoyer** à côté d'un appareil pour lui envoyer directement un fichier ou du texte.
- **Confirmation du receveur** : Le destinataire reçoit une boîte de dialogue d'invitation (*Accepter / Refuser*). Une fois acceptée, le transfert démarre immédiatement via DataChannel WebRTC local.
- **Paramètres de confidentialité** : Il est possible de désactiver la découverte locale ou de personnaliser le nom de son appareil dans les **Paramètres**.

---

## Préparer un transfert et inviter le receveur

Ce workflow permet au donneur de préparer le contenu et d'ouvrir QRShare sur le bon écran chez le receveur avant de transmettre les données.

1. Sur l'accueil, appuyez sur **Préparer un transfert**.
2. Choisissez **Fichier** ou **Texte**, puis sélectionnez un ou plusieurs fichiers ou saisissez le texte.
3. Choisissez la politique de transfert :
   - **Hors réseau uniquement** — seuls les modes hors réseau (QR statique, QR animé, CIMBAR expérimental ou audio expérimental) sont proposés. WebRTC et le partage système sont exclus, quelle que soit la taille.
   - **Privilégier le hors réseau** — un mode optique est recommandé, mais les modes réseau restent disponibles.
   - **Tous les modes** — QRShare peut notamment recommander WebRTC lorsque le contenu ne tient pas dans un QR statique.
4. Vérifiez le mode recommandé ou choisissez un autre mode autorisé. La taille n'est qu'un des critères : la politique choisie est toujours respectée.
5. Montrez d'abord le QR code d'invitation au receveur. Ce QR contient uniquement un lien vers QRShare et ouvre directement l'écran de réception correspondant ; il ne contient pas le fichier.
6. Quand le receveur est prêt, appuyez sur **Le receveur est prêt — commencer l'envoi**.

Si plusieurs fichiers sont sélectionnés, QRShare les regroupe automatiquement dans une archive ZIP de transfert, puis les extrait chez le receveur. La sélection est limitée à 50 Mo au total ; CIMBAR est proposé jusqu'à environ 33 Mo et l'audio jusqu'à 8 Ko ; pour plusieurs fichiers, ces limites s'appliquent à la taille de l'archive ZIP. Si le contenu dépasse la limite du mode choisi, le mode revient au mode recommandé. L'audio n'est recommandé que si l'appareil n'a pas de caméra et que le contenu fait au plus 1 Ko.

### Transmettre du texte par une URL

Une application peut ouvrir directement le sélecteur d'envoi avec une URL de la forme :

```text
https://s-celles.github.io/QRShare/#/send?data=Bonjour&policy=prefer-airgap
```

`data` (ou son alias `text`) contient le texte encodé pour une URL. `policy` accepte `airgap`, `prefer-airgap` ou `any`. En l'absence d'une politique valide, QRShare privilégie le mode hors réseau.

L'adresse peut aussi transporter un **fichier texte** au lieu d'un message, avec trois paramètres facultatifs :

- `name` (par exemple `note.md`) et/ou `type` (un type de média `text/*`, par exemple `text/markdown; charset=utf-8`) : le contenu devient un fichier portant ce nom et ce type, et le destinataire reçoit `note.md` plutôt que `message.txt`. Avec `type` seul, le fichier s'appelle `note.md`, `note.csv` ou `note.txt` ; avec `name` seul, le type est déduit de l'extension (`.md`, `.csv`, `.txt`…) ou vaut texte brut. Seul le dernier segment du chemin est conservé ; les noms contenant des caractères de contrôle, de mise en forme bidirectionnelle, des séparateurs de ligne ou de paragraphe ou une marque d'ordre des octets, ou dépassant 255 octets, sont refusés. Les types autres que `text/*` et les jeux de caractères autres qu'UTF-8 sont refusés également.
- `enc=deflate-b64u` : `data` est compressé en DEFLATE brut (`CompressionStream("deflate-raw")`) puis encodé en base64url sans remplissage, ce qui raccourcit l'adresse. Sans `name` ni `type`, le texte décompressé est envoyé comme message.

```text
https://s-celles.github.io/QRShare/#/send?policy=prefer-airgap&enc=deflate-b64u&name=note.md&type=text%2Fmarkdown&data=U1bwyy9J5eLySM3JyddRKM8vyklR5AIA
```

Un fichier reçu par l'adresse ouvre le sélecteur de transfert comme tout fichier transmis (*Fichier : note.md*), sans QR code statique, et rien n'est envoyé avant le choix d'un mode ; `policy` et `mode` fonctionnent comme pour la [transmission entre applications](#échanger-des-fichiers-avec-dautres-applications-web). Un fichier est limité à **1 Mio** (1 048 576 octets) une fois décompressé, et la limite est vérifiée pendant la décompression. Un contenu endommagé, tronqué, trop volumineux ou qui n'est pas en UTF-8 est refusé avec un message qui en donne la raison, et rien ne peut être envoyé. Les applications peuvent vérifier que QRShare prend en charge ces paramètres : son manifeste liste `send-file-fragment` dans `qrshare_handoff.features` ; les versions plus anciennes envoient le contenu comme texte.

Une fois le contenu lu (`data`, `text`, `enc`, `name` et `type`), QRShare le retire de la barre d'adresse et de l'entrée d'historique courante, en gardant les autres paramètres : Précédent et Suivant, la restauration de session et les favoris ne le contiennent plus, et recharger le sélecteur affiche alors *Aucune donnée fournie*. La partie après `#` n'est jamais envoyée au serveur qui héberge QRShare.

### Échanger des fichiers avec d'autres applications web

Des applications web comme [Progressive Web Office](https://github.com/s-celles/progressive-web-office) peuvent confier des fichiers à QRShare, et récupérer les fichiers reçus, directement dans le navigateur (protocole de transmission entre applications, version 1) :

- **Application → QRShare** : l'application ouvre `#/send?handoff=1&policy=...`. QRShare affiche *En attente du fichier de l'application…*, reçoit le fichier puis ouvre le sélecteur de transfert avec *Reçu de <application>*. Rien n'est envoyé tant que vous n'avez pas choisi un mode de transfert.
- **QRShare → Application** : l'application ouvre l'écran de réception avec un paramètre `return`, par exemple `#/receive/qr?policy=airgap&return=https%3A%2F%2Fexample.org%2Fapp%2F`. Une fois le fichier reçu, le bouton **Ouvrir dans <hôte>** le transmet à cette application uniquement.

Les fichiers partagés vers QRShare depuis la feuille de partage du système s'ouvrent également dans le sélecteur de transfert.

Pour les développeurs : les deux fenêtres échangent des messages `{ type: "qrshare-handoff", version: 1, action }` avec `postMessage` — `ready` (fenêtre qui reçoit → sa fenêtre d'origine), `file` (`name`, `mimeType`, `data` sous forme d'`ArrayBuffer`, envoyé à l'origine exacte) et `received`. Les fichiers sont limités à 200 Mo. Les applications peuvent vérifier la prise en charge au préalable : le `manifest.webmanifest` de QRShare liste les versions du protocole dans `qrshare_handoff.versions`.

**La version 2** ajoute deux paramètres facultatifs, annoncés dans le manifeste par `"versions": [1, 2]` et `"features": ["mode", "reply-opener"]` :

- `mode=animated-qr` (ou `cimbar`, `webrtc`, `share`) sur `#/send?handoff=1` : une fois le fichier reçu, QRShare passe directement à ce mode de transfert, si la politique l'autorise, sans afficher le sélecteur.
- `reply=opener` sur `#/receive/...?return=<app>` : après le clic sur *Ouvrir dans …*, QRShare renvoie le message `file` à la fenêtre qui l'a ouvert, uniquement vers l'origine de `return`, puis se ferme. Si cette fenêtre n'existe plus, il ouvre une nouvelle fenêtre comme en version 1.

**Applications sans fenêtre d'origine.** Une application de bureau (par exemple construite avec Tauri ou Electron) qui ouvre QRShare dans le navigateur du système n'a pas de `window.opener` : la transmission par `postMessage` ne peut pas l'atteindre. Quand le manifeste liste la fonctionnalité `send-file-fragment`, une telle application peut placer un fichier texte dans l'adresse, avec `name`, `type` et `enc=deflate-b64u` comme décrit dans [Transmettre du texte par une URL](#transmettre-du-texte-par-une-url) (1 Mio au plus une fois décompressé). Limites de confidentialité : QRShare retire le contenu de l'adresse et de l'entrée d'historique courante, mais le navigateur peut avoir déjà enregistré l'adresse d'origine dans son historique global et ses suggestions, ce qu'une page ne peut pas effacer ; sur un ordinateur, l'adresse est aussi passée sur la ligne de commande du navigateur, où d'autres programmes locaux peuvent la lire. Certains systèmes raccourcissent aussi les adresses longues : sous Windows, ouvrir une URL depuis une application la couperait vers 2 000 caractères, donc gardez les notes courtes ou vérifiez la longueur de l'adresse avant de l'ouvrir. Pour un contenu sensible, préférez la transmission par `postMessage` quand elle est possible.

---

## Partager des fichiers via le partage natif

Cette méthode utilise le dialogue de partage intégré à votre navigateur pour envoyer des fichiers vers n'importe quelle application compatible (messagerie, e-mail, stockage cloud, etc.).

1. Appuyez sur **Envoyer (Partage)**
2. Déposez des fichiers ou cliquez pour parcourir et sélectionner un ou plusieurs fichiers
3. Le dialogue de partage natif s'ouvre — choisissez l'application cible
4. Le fichier est transmis à l'application sélectionnée

**Remarque :** Cette fonctionnalité nécessite un navigateur compatible avec l'API Web Share (la plupart des navigateurs mobiles et certains navigateurs de bureau). Si non supportée, un message d'erreur s'affiche.

---

## Envoyer un fichier par QR code (sans internet)

Cette méthode ne nécessite **aucune connexion internet**. Le fichier est transmis optiquement, d'écran à caméra.

```mermaid
sequenceDiagram
    participant E as Émetteur
    participant R as Récepteur

    E->>E: Sélectionner le fichier
    E->>E: Compresser & encoder (codes fontaine)
    loop QR codes animés
        E->>R: Afficher le QR à l'écran
        R->>R: Scanner avec la caméra
    end
    R->>R: Décoder & décompresser
    R->>R: Télécharger le fichier
```

**Sur l'appareil qui envoie :**
1. Appuyez sur **Envoyer (QR)**
2. Déposez un fichier ou cliquez pour en choisir un (50 Mo maximum)
3. Choisissez un mode d'encodage :
   - **Haute vitesse** — QR codes plus grands, adapté aux bonnes conditions de scan
   - **Équilibré** — Compromis entre capacité et fiabilité
   - **Haute fiabilité** — QR codes plus petits, très fiable
4. Un QR code animé s'affiche à l'écran — ne fermez pas la page
5. Ajustez les paramètres de transfert si nécessaire :
   - **Fréquence d'images** (1–30 FPS, par défaut : 10) — Des valeurs plus basses donnent plus de temps à la caméra pour scanner chaque image
   - **Taille de bloc** (50–1000 octets, par défaut : 250) — Des blocs plus petits produisent des QR codes plus simples, plus faciles à scanner

**Sur l'appareil qui reçoit :**
1. Appuyez sur **Recevoir (QR)**
2. Appuyez sur **Démarrer le scan**
3. Pointez la caméra vers le QR code animé de l'appareil émetteur
4. La barre de progression montre l'avancement du transfert, ainsi que le débit et le temps écoulé
5. Une fois terminé, le fichier se télécharge automatiquement

---

## Envoyer un fichier par WebRTC (avec internet)

Cette méthode utilise une connexion réseau mais le fichier transite directement d'appareil à appareil, sans passer par un serveur.

La découverte de pair utilise plusieurs stratégies de signalisation en parallèle (relais Nostr, trackers BitTorrent, brokers MQTT) pour une meilleure fiabilité. La première stratégie à découvrir le pair l'emporte, les autres sont annulées.

```mermaid
sequenceDiagram
    participant E as Émetteur
    participant Sig as Signalisation (Nostr/Torrent/MQTT)
    participant R as Récepteur

    R->>Sig: Créer la salle (afficher QR + Room ID)
    E->>Sig: Rejoindre la salle (scanner QR ou saisir ID)
    Sig->>E: Découverte du pair (course parallèle)
    Sig->>R: Découverte du pair (course parallèle)
    E-->>R: Connexion WebRTC établie
    E->>R: Vérifier le code de confirmation
    E->>E: Sélectionner le(s) fichier(s)
    E->>R: Transfert du fichier (pair-à-pair)
    R->>R: Télécharger le fichier
```

**Sur l'appareil qui reçoit :**
1. Appuyez sur **Recevoir (WebRTC)**
2. Un QR code s'affiche avec un identifiant de salle (Room ID)

**Sur l'appareil qui envoie :**
1. Appuyez sur **Envoyer (WebRTC)**
2. Scannez le QR code du récepteur ou saisissez le Room ID manuellement
3. Vérifiez que le **code de confirmation à 4 chiffres** est identique sur les deux appareils
4. Sélectionnez le(s) fichier(s) à envoyer
5. Le transfert démarre automatiquement

---

## Barre de navigation

En haut de chaque page :

- **QRShare** (à gauche) — Retour à la page d'accueil
- Version et hash de build (à côté du titre) — Ouvre la fenêtre « À propos »
- Bouton de thème — Passer de ◐ Auto (suit le réglage du système) à ☀ Clair puis ☾ Sombre
- **?** — Ce guide utilisateur
- Icône livre — Toute la documentation (ce guide, fonctionnement, connectivité, édition collaborative, architecture, développement — pages en anglais sauf ce guide)
- **i** — Fenêtre « À propos » : version, liens, QR code de l'application
- Roue dentée — Paramètres (langue, thème, paramètres WebRTC)
- **← Retour** — Retour à la page d'accueil (présent sur chaque sous-page)

---

## Paramètres WebRTC

Accès via **Paramètres → Paramètres WebRTC** (ou directement à `/#/settings/webrtc`).

### Mode de connexion

- **Parallèle** (par défaut) — Toutes les stratégies activées sont essayées simultanément. La première à établir une connexion gagne. C'est l'approche la plus rapide.
- **Séquentiel** — Les stratégies sont essayées une par une dans l'ordre configuré. En cas d'échec (timeout de 10 secondes), la suivante est essayée. Utile si vous souhaitez privilégier une stratégie spécifique.

### Stratégies de signalisation

QRShare utilise plusieurs stratégies de signalisation pour aider deux appareils à se trouver pour le transfert WebRTC :

| Stratégie | Protocole | Description |
|-----------|-----------|-------------|
| **nostr** | Relais Nostr | Réseau de relais décentralisé |
| **torrent** | Trackers BitTorrent | Protocole tracker WebTorrent |
| **mqtt** | Courtiers MQTT | Protocole de messagerie léger |

Pour chaque stratégie vous pouvez :

- **Activer/désactiver** via la case à cocher
- **Réordonner** avec les flèches haut/bas (l'ordre est important en mode séquentiel)
- **Modifier les URL des relais** (une par ligne) pour utiliser des serveurs personnalisés

Au moins une stratégie doit rester activée. Laissez les URL des relais vides pour utiliser les valeurs par défaut.

### Réinitialisation

Cliquez sur **Réinitialiser les valeurs par défaut** pour restaurer tous les paramètres WebRTC à leurs valeurs d'origine.

---

## Export / Import des paramètres

Vous pouvez sauvegarder et restaurer tous les paramètres de QRShare (thème, langue et configuration WebRTC) via des fichiers TOML.

### Export

1. Allez dans **Paramètres**
2. Cliquez sur **Exporter les paramètres (TOML)**
3. Un fichier `qrshare-config.toml` est téléchargé

### Import

1. Allez dans **Paramètres**
2. Cliquez sur **Importer les paramètres (TOML)**
3. Sélectionnez un fichier `.toml` précédemment exporté
4. Tous les paramètres sont appliqués immédiatement

Cela permet de partager votre configuration entre appareils ou de restaurer vos paramètres après avoir effacé les données du navigateur.

---

## Transfert CIMBAR expérimental

CIMBAR est un mode optique hors réseau à haut débit utilisant des matrices de
symboles colorés. Sélectionnez **Envoyer (CIMBAR — Expérimental)** sur le donneur
et **Recevoir (CIMBAR — Expérimental)** sur le receveur. Le workflow
**Préparer un transfert** peut également générer l'invitation correspondante et
précharger le fichier côté donneur.

Le décodeur navigateur libcimbar est encore en version bêta. Utilisez une bonne
luminosité, maximisez la matrice sur l'écran et conservez le mode QR animé
standard comme solution de repli. La limite du protocole CIMBAR est d'environ
33 Mo après compression. Dès que le résultat est reconstruit, la zone caméra
disparaît. Un fichier peut ensuite être téléchargé ou partagé avec le dialogue
système. Un message texte préparé dans QRShare est affiché directement avec les
mêmes actions que sur les autres récepteurs : copier, télécharger en `.txt` et
partager.

---

## Transfert audio expérimental

L'audio envoie un texte court ou un petit fichier **sous forme de son** : le
donneur joue des tonalités par son haut-parleur et le receveur les décode depuis
son microphone. Ni réseau, ni caméra, ni ligne de vue ne sont nécessaires, il
suffit que les deux appareils s'entendent. C'est utile quand les caméras sont
inutilisables (pas de caméra, objectif abîmé, écran impossible à montrer), pour
des mots de passe Wi-Fi, des clés, des notes courtes ou de petits fichiers de
configuration.

### Utilisation

1. Sur le receveur, touchez **Recevoir (Audio — Expérimental)**, puis
   **Commencer l'écoute**, et autorisez le microphone. Le receveur détecte
   automatiquement le profil du donneur.
2. Sur le donneur, touchez **Envoyer (Audio — Expérimental)**, choisissez
   **Fichier** ou **Texte**, puis appuyez sur **Lire**. L'audio peut aussi être
   choisi dans le sélecteur de transfert et dans **Préparer un transfert**, dont
   le QR code d'invitation ouvre l'écran de réception audio sur le receveur. Un
   lien avec `autostart=1` lance l'écoute immédiatement ; si le navigateur exige
   d'abord un appui, un grand bouton **Touchez pour commencer l'écoute**
   apparaît.
3. Le donneur joue des paquets en continu. Chaque paquet porte un morceau
   différent d'un code fontaine : les paquets manqués ou abîmés ne gênent pas,
   le receveur termine dès qu'il en a entendu assez. Appuyez sur **Arrêter** une
   fois que le receveur affiche le résultat. Si vous changez de profil ou de code
   sur le donneur pendant que le receveur écoute, le receveur suit
   automatiquement la nouvelle émission du même contenu.

Le receveur affiche le niveau d'entrée, un badge **Signal détecté**, les paquets
décodés et rejetés, les symboles uniques reçus par rapport aux symboles
nécessaires, et le débit effectif. À la fin du transfert, le microphone est
libéré et le résultat s'affiche comme pour les autres receveurs : vérification
SHA-256, texte affiché directement, ou fichier avec aperçu, **Télécharger**,
**Partager** et **Ouvrir dans …** ; un contenu reçu d'une version antérieure de
QRShare et chiffré par mot de passe affiche la carte de déverrouillage.

### Profils et débits

| Profil | Bande | Débit net approx. | Quand l'utiliser |
|---|---|---|---|
| **Robuste** (par défaut) | 1,5–6,3 kHz, audible | environ 22 octets/s | Usage normal, téléphones et ordinateurs portables |
| **Rapide** | 1,5–6,3 kHz, audible | environ 53 octets/s | Pièce calme, appareils proches |
| **Ultrasonique** (Avancé, moins fiable) | 18,5–19,8 kHz, mi-niveau, difficile à entendre pour la plupart des adultes | environ 5 octets/s | Quand les tonalités audibles posent problème ; gardez le volume vers 50–70 % (plus fort ajoute une distorsion audible) ; beaucoup de haut-parleurs et de micros l'atténuent |

Par exemple, un texte de 1 Ko compressé à environ 600 octets prend environ une
demi-minute avec Robuste et environ 13 secondes avec Rapide. Le donneur affiche
la durée minimale estimée avant d'appuyer sur Lire. Dans **Avancé**, le donneur
peut aussi choisir le code fontaine : **Automatique (Wirehair)**, par défaut et
le plus efficace, ou **LT (compatibilité)** si le receveur signale que Wirehair
ne peut pas être chargé.

### Limites de taille

L'audio convient aux contenus jusqu'à **1 Ko**. Jusqu'au maximum absolu de
**8 Ko**, il reste disponible mais lent (plusieurs minutes) ; au-delà de 8 Ko, le
donneur refuse et suggère les QR codes animés ou CIMBAR.

### Conseils

- Réglez le volume multimédia du donneur entre 70 et 100 %.
- Gardez les appareils à 10–50 cm l'un de l'autre dans une pièce calme.
- N'utilisez pas d'enceinte ni de casque Bluetooth (leurs codecs déforment les
  tonalités).
- Sur iPhone, QRShare demande au système de jouer le son même en mode
  silencieux, lorsque Safari le permet.
- Si le receveur affiche **Trop faible**, rapprochez-vous ou montez le volume ;
  s'il affiche **Saturation**, baissez le volume.

### Limitations et confidentialité

- C'est une diffusion à sens unique : le donneur ne sait pas quand le receveur a
  terminé.
- Certains navigateurs (notamment sur iOS) peuvent encore appliquer un
  traitement de la voix au microphone, ce qui réduit la fiabilité.
- Le son se diffuse : toute personne à portée d'oreille, ou tout appareil
  d'enregistrement, peut capter le transfert. Pour un contenu sensible, voir
  *Transferts chiffrés (scellés)* ci-dessous. Le microphone n'est utilisé que
  pendant l'écoute, et aucun son n'est enregistré.

### Transferts chiffrés (scellés)

Cochez **Chiffrer avec un mot de passe** sur le donneur audio et transmettez le
mot de passe au receveur par un autre moyen (à voix haute, par écrit, jamais par
le même canal sonore). Le transfert est alors **scellé** : rien de lisible ne
passe sur les ondes.

- Le contenu, le nom du fichier, sa taille exacte et sa nature (texte ou
  fichier) sont tous chiffrés (AES-256-GCM, clé dérivée du mot de passe par
  PBKDF2-SHA256).
- La taille transmise est arrondie au multiple de 256 octets supérieur : une
  personne qui écoute n'apprend qu'un ordre de grandeur ; les petits transferts
  durent quelques secondes de plus.
- Chaque transfert utilise un identifiant aléatoire, sans lien avec son contenu.

Sur le receveur, saisissez le mot de passe dans le champ **Mot de passe** avant
d'appuyer sur **Commencer l'écoute**, ou plus tard : quand un transfert scellé
est détecté, le receveur demande le mot de passe et **continue d'écouter**
pendant ce temps, rien n'est donc perdu. Un mot de passe incorrect est signalé
dès le premier paquet de métadonnées entendu ; corrigez-le et appuyez sur
**Déverrouiller**. À la fin du transfert, le contenu s'affiche déjà déchiffré.

Ce qui reste visible : la durée d'émission, et donc l'ordre de grandeur de la
taille.

---

## Sessions audio expérimentales (chat par le son)

Une session audio connecte deux appareils (ou un petit groupe) **par le son**,
comme une connexion WebRTC mais sans aucun réseau. Une fois connectés, les
participants discutent par messages courts et s'envoient des fichiers, le tout
chiffré.

1. Sur un appareil, ouvrez **Session audio — chat (Expérimental)**, gardez ou
   changez votre nom, choisissez un profil (Rapide par défaut ; Robuste pour les
   pièces bruyantes ; Ultrasonique, à peine audible mais moins fiable) et
   appuyez sur **Créer**. L'appareil annonce la session par de courts bips toutes
   les quelques secondes.
2. Sur l'autre appareil, ouvrez le même écran et appuyez sur **Rejoindre**. Les
   sessions entendues à proximité s'affichent ; appuyez sur **Rejoindre** à côté
   de la bonne.
3. Les deux écrans affichent les membres et un **code de vérification à 4
   chiffres**. Vérifiez que le code est identique sur chaque appareil : s'il
   diffère, quelqu'un s'est peut-être intercalé — quittez la session.
4. Écrivez vos messages (180 octets au plus chacun). Vos messages affichent
   **✓ 0/1** en attente, puis **✓✓** une fois reçus par tous, ou **✗ non remis**
   après plusieurs tentatives. Un fichier peut être envoyé à la session avec
   **Envoyer un fichier** ; les membres le reçoivent automatiquement et il
   apparaît dans la conversation.

En bref, le fonctionnement :

- **Chiffrement sans mot de passe à transmettre** : à la connexion, les deux
  appareils échangent des clés publiques (P-256) par le son et en déduisent une
  clé commune ; l'hôte transmet ensuite la clé de session. Chaque message et
  fichier est chiffré (AES-256-GCM). Le code de vérification est calculé à partir
  des clés : un appareil qui relaierait l'échange afficherait un autre code.
- **Un seul appareil parle à la fois** : chaque appareil attend le silence et un
  court délai aléatoire avant d'émettre, comme un talkie-walkie. Les messages non
  confirmés sont renvoyés automatiquement.
- **Plusieurs participants** : jusqu'à 6 appareils peuvent rejoindre la même
  session ; chaque message parvient à tous et le code est le même partout.
  Chaque appareil doit entendre tous les autres (pas encore de relais).
- Un membre silencieux depuis plus de 75 secondes est affiché *absent* ;
  **Quitter la session** prévient les autres.

L'écran estime la durée : sous chaque profil à la création d'une session, à côté
du nombre d'octets pendant la saisie, et dans la conversation à l'envoi d'un
fichier. Comptez, jusqu'au ✓✓ d'un message court, environ 5 secondes en Rapide,
7 secondes en Robuste et 17 secondes en Ultrasonique ; un fichier de 1 Ko prend
environ 1 minute en Rapide. Gardez les deux écrans ouverts, les appareils à
quelques mètres (moins de 1 à 2 m en Ultrasonique) et le volume multimédia élevé.
Si un bouton **Touchez pour activer le son** apparaît, touchez-le : le navigateur
garde le son coupé jusque-là. Pendant la connexion, l'écran indique le nombre de
demandes envoyées ; s'il augmente sans connexion, montez le volume et rapprochez
les appareils.
Sur iPhone, enregistrer et jouer en même temps peut faire passer le son par
l'écouteur, à volume réduit.

---

## Tableau de collage expérimental (anonyme, avec preuves d'existence)

Le tableau de collage est un salon où l'on partage de courts textes — texte brut
ou Markdown — avec des images et des fichiers, sous un **pseudonyme de session**.
Il nécessite un réseau (les mêmes relais de signalisation que WebRTC). **Rien
n'est stocké nulle part** : un collage ne vit que dans la mémoire des appareils
connectés et disparaît dès qu'aucun appareil connecté ne le détient.

### Créer et rejoindre un tableau

1. Ouvrez **Tableau de collage (expérimental)** dans le groupe WebRTC de l'écran
   d'accueil et appuyez sur **Créer**. Le tableau affiche un **code de salon** de
   16 caractères (par exemple `7KQ2-M9XD-4TPA-WZ3H`) et, à la demande, un
   **QR code**.
2. Les autres scannent le QR code (avec **Scanner** ou toute application photo
   qui ouvre QRShare), ou appuient sur **Rejoindre** et saisissent le code. La
   casse, les tirets et les espaces sont ignorés, `I`/`L` valent `1` et `O`
   vaut `0`.
3. L'en-tête indique le nombre de pairs connectés. **Quitter le tableau** (ou
   fermer la page) efface de l'appareil le tableau, ses pièces jointes et ses
   clés.

Quiconque connaît le code du salon peut lire et publier : ne le partagez qu'avec
les participants prévus. Quand le tableau est ouvert depuis un lien, le code est
retiré de la barre d'adresse.

### Publier

- Choisissez **Markdown** (par défaut) ou **Texte brut**, écrivez, et utilisez
  **Aperçu** pour voir le Markdown tel que les autres le verront. Un collage
  contient jusqu'à 16 Kio de texte ; vous pouvez publier au plus une fois toutes
  les 3 secondes.
- **Joignez des fichiers** (4 au plus par collage) avec le bouton, en collant
  depuis le presse-papiers ou par glisser-déposer. En Markdown, une référence
  comme `![photo.webp](attachment:<sha256>)` est insérée à la position du curseur.
- Chaque collage est **signé** avec une clé créée pour ce seul tableau, sans lien
  avec l'identité de votre appareil ni vos contacts. Les autres vous voient sous
  un pseudonyme et une couleur (par exemple *Swift Crimson Falcon*) suivis de
  8 chiffres hexadécimaux de l'empreinte de la clé ; vos propres collages sont
  marqués **vous**.
- L'heure affichée est **déclarée par l'horloge de l'appareil de l'auteur** et
  n'est pas vérifiée ; l'heure de réception sur cet appareil est affichée à côté,
  et un collage daté de plus de 5 minutes dans le futur est signalé *daté dans le
  futur*.

### Ce qui est protégé, ce qui ne l'est pas

- Les **images** (PNG, JPEG, WebP, GIF) sont réencodées sur votre appareil avant
  d'être jointes : orientation appliquée, réduites à 2048 px au plus, enregistrées
  en WebP (ou PNG/JPEG), la première image seulement pour les GIF, et tout bloc de
  métadonnées restant supprimé. Aucune donnée EXIF, position GPS, modèle
  d'appareil, profil ICC ni commentaire ne quitte l'appareil. Une image fait au
  plus 1,5 Mio après réencodage.
- Les **autres fichiers** (jusqu'à 5 Mio) sont envoyés **tels quels** : un PDF ou
  un document bureautique peut nommer son auteur, une vidéo peut contenir des
  données d'appareil. QRShare vous prévient et ne les supprime pas.
- Le contenu reçu vient de participants anonymes, donc QRShare l'affiche avec
  prudence : le Markdown est rendu sans aucun HTML, script ni style ; les liens
  s'ouvrent dans un nouvel onglet seulement pour les adresses `http`, `https` et
  `mailto` ; **les images distantes ne sont jamais chargées** (une puce indique le
  site) ; seules les vraies images matricielles sont affichées, jusqu'à
  2048 × 2048 pixels ; l'audio et la
  vidéo ne se lisent qu'en appuyant sur **Lire** ; tout le reste — SVG, HTML,
  PDF, archives, programmes — est une **puce de téléchargement** et n'est jamais
  ouvert par QRShare. Les fichiers exécutables et scripts affichent un
  avertissement et demandent confirmation avant le téléchargement.
- Un tableau contient au plus 500 collages, 4 Mio de texte et 32 Mio de pièces
  jointes, et 50 collages ou 8 Mio de pièces jointes par auteur ; les pièces
  jointes ne comptent qu'une fois arrivées. Les appareils qui envoient des
  données invalides sont ignorés après 5 erreurs. Quiconque a le code du salon
  peut encore saturer le tableau sous de nombreux pseudonymes : il refuse alors
  les nouveaux collages mais garde les anciens.

### Exporter

**Exporter** enregistre une copie lisible tant que vous voyez le tableau :

- **ZIP** (par défaut s'il y a des pièces jointes ou des preuves) : `board.md`,
  les pièces jointes dans `attachments/`, et pour chaque collage sa déclaration,
  sa signature et sa preuve dans `proofs/`. Les déclarations contiennent une
  étiquette à sens unique du salon : qui les détient peut savoir que les collages
  viennent du même tableau.
- **Markdown seul** : `board.md`, où les pièces jointes sont remplacées par une
  mention donnant leur nom et leur SHA-256.

Chaque collage commence par un en-tête court : le pseudonyme, l'heure déclarée en
UTC (marquée *self-declared*, et *in the future* si elle était en avance sur votre
horloge), le statut OpenTimestamps en quelques mots quand le collage a une preuve
(*pending*, *Bitcoin claimed, not verified* ou *confirmed in Bitcoin (checked)*),
et les liens vers ses pièces jointes (ou *not included*). Les collages Markdown
sont cités et leur HTML brut échappé, les collages en texte brut sont dans un bloc
de code : aucun collage ne peut modifier la structure de l'export. Le code du
salon et les clés ne sont jamais exportés.

Les détails techniques sont dans le **frontmatter YAML** en tête du fichier
(entre les deux lignes `---`), lisible par des outils comme les générateurs de
sites statiques ou toute bibliothèque YAML : `qrshare_export: 1`, l'heure de
l'export et, pour chaque collage, son identifiant (le SHA-256 de sa déclaration),
son pseudonyme, son empreinte et sa clé publique, l'heure déclarée
(`declared_at_self_declared: true`), `future`, le format, le SHA-256 de la
source, le statut de la signature, l'état OpenTimestamps (statut, calendriers en
attente, hauteurs Bitcoin vérifiées ou seulement annoncées) et les pièces jointes
(nom, type, taille, SHA-256, présence du fichier et son chemin dans le ZIP).
Chaque valeur texte est une chaîne JSON : un nom ou un type de fichier ne peut pas
casser le frontmatter.

### Prouver qu'un collage existait (OpenTimestamps)

Tout participant peut obtenir une **preuve d'existence antérieure** d'un collage
avec [OpenTimestamps](https://opentimestamps.org) :

1. Appuyez sur **Horodater (OpenTimestamps)** sous un collage. La première fois,
   QRShare explique ce qui est envoyé : une empreinte masquée de 32 octets du
   collage — jamais son contenu — à des serveurs calendriers publics, qui voient
   aussi votre adresse IP et l'heure de la requête.
2. La preuve est d'abord **en attente**. Si vous avez écrit le collage, elle est
   signée avec votre clé de session et partagée avec le tableau (*preuve
   partagée par l'auteur*) ; seul l'auteur peut partager une preuve, donc une
   preuve envoyée par quelqu'un d'autre est refusée. Si quelqu'un d'autre l'a
   écrit, votre preuve reste sur votre appareil (*votre propre preuve*) : vous
   la voyez à côté de celle de l'auteur et pouvez la télécharger et l'exporter,
   mais elle n'est jamais envoyée. Quelques
   heures plus tard, une fois qu'un calendrier l'a ancrée dans Bitcoin, appuyez
   sur **Mettre la preuve à niveau** : le statut devient *attestation Bitcoin
   annoncée (bloc N), non vérifiée*. **Vérifier dans Bitcoin** compare la preuve
   avec ce bloc via un explorateur de blocs ; si elle correspond, le statut
   devient *ancrée dans Bitcoin*. Jusque-là, une attestation Bitcoin — reçue d'un
   calendrier ou d'un autre participant — n'est qu'une annonce, y compris dans
   les exports. Les calendriers encore en attente sont affichés à côté, et
   **Mettre la preuve à niveau** reste disponible tant que l'un d'eux est en
   attente.
3. Dans **Téléchargements**, enregistrez la déclaration
   (`paste-<id>.statement`), sa signature (`.sig`), la preuve
   (`.statement.ots`) et la source.

La preuve porte sur la **déclaration** : le texte source exactement tel
qu'écrit, le SHA-256 de chaque pièce jointe, la clé de l'auteur et l'heure
déclarée. Elle montre que la déclaration existait **au plus tard** au bloc
Bitcoin ; elle ne dit rien de qui l'a écrite ni de la véracité de l'heure
déclarée.

Pour vérifier une preuve plus tard, sans rejoindre de tableau, ouvrez **Vérifier
une preuve** depuis l'écran du tableau de collage et choisissez la déclaration,
son `.ots` et éventuellement son `.sig` et les pièces jointes : QRShare vérifie
l'empreinte, la signature et les pièces jointes, affiche le collage, rejoue la
preuve, peut la mettre à niveau et permet de télécharger le `.ots` mis à niveau.
Avec le client de référence, la vérification qui ne fait confiance qu'à votre
propre nœud Bitcoin est :

```bash
ots upgrade paste-<id>.statement.ots
ots verify paste-<id>.statement.ots   # le fichier de déclaration doit être à côté
```

---

## Partage de messages texte

Les trois méthodes de transfert (Partage, QR, WebRTC) prennent en charge l'envoi de messages texte en plus des fichiers. En entrant dans une vue d'envoi, un bouton **Fichier / Texte** en haut permet de choisir le type de contenu.

### Envoyer du texte

1. Sélectionnez un mode d'envoi (Partage, QR ou WebRTC)
2. Basculez le sélecteur de **Fichier** à **Texte**
3. Saisissez ou collez votre message dans la zone de texte (jusqu'à 100 000 caractères)
4. Le compteur de caractères s'affiche sous la zone de saisie
5. Appuyez sur le bouton d'envoi/partage

En mode QR, un texte court est encodé dans un seul QR code. Un texte plus long utilise le même pipeline de codes fontaine que les fichiers.

### Recevoir du texte

Lorsqu'un autre appareil envoie un message texte, le récepteur le détecte automatiquement et affiche le texte directement au lieu de déclencher un téléchargement. Trois boutons d'action sont disponibles :

- **Copier dans le presse-papiers** — Copie le texte dans votre presse-papiers
- **Télécharger en fichier** — Enregistre le texte en fichier `.txt`
- **Partager** — Ouvre le dialogue de partage natif (si disponible)

### Partager du texte depuis d'autres applications

Si QRShare est installée en tant que PWA, vous pouvez partager du texte depuis d'autres applications directement vers QRShare via le menu de partage du système. QRShare s'ouvrira en mode envoi avec le texte pré-rempli.

---

## Questions fréquentes

**L'application a-t-elle besoin d'internet ?**
Non pour les modes QR code, CIMBAR (transferts optiques) et audio (transfert par le son). Oui pour le mode WebRTC. Les outils Scanner et Créateur fonctionnent sans internet après le premier chargement.

**Quels navigateurs sont compatibles ?**
Tout navigateur moderne (Chrome, Firefox, Safari, Edge) sur ordinateur ou mobile.

**Mes fichiers passent-ils par un serveur ?**
Non. En mode QR, le transfert est purement optique. En mode WebRTC, le fichier va directement d'un appareil à l'autre.

**Puis-je installer l'application ?**
Oui. QRShare est une Progressive Web App (PWA) : votre navigateur peut vous proposer de l'installer sur votre écran d'accueil pour un accès hors-ligne.

**Pourquoi un fichier Markdown reçu diffère-t-il de sa source ?**
Un fichier `.md` reçu vient de quelqu'un d'autre : son aperçu est donc affiché avec prudence, comme un collage du tableau de collage. Le HTML qu'il contient est affiché comme du texte, seuls les liens `http`, `https` et `mailto` sont cliquables (ils s'ouvrent dans un nouvel onglet), et les images venant de sites web ne sont jamais chargées : une puce indique le site et n'ouvre l'image que si vous cliquez dessus. **Télécharger** donne toujours le fichier exactement tel que reçu.
