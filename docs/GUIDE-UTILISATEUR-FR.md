# Guide utilisateur complet de Cuspide

Ce guide explique les fonctions actuellement disponibles dans Cuspide pour le personnel du cabinet et les patients. L’affichage et les actions visibles dépendent des autorisations attribuées à chaque membre. Les données d’un cabinet restent séparées de celles des autres cabinets.

Le logiciel fonctionne en français, en anglais et en arabe avec une mise en page de droite à gauche. Les montants sont enregistrés dans la devise du cabinet et les dates suivent son fuseau horaire.

Fonctions vérifiées dans la version du 30 novembre 2026. Les fonctions marquées **Selon module** ne sont visibles que si elles sont incluses dans l’abonnement du cabinet et autorisées pour votre rôle.

## Utiliser ce guide efficacement

Vous n’avez pas besoin de lire tout le document avant de commencer. Choisissez d’abord votre parcours :

| Votre besoin | Commencez ici |
| --- | --- |
| Préparer le cabinet | [Premiers pas](#premiers-pas), [Paramètres du cabinet](#paramètres-du-cabinet), [Sécurité du compte](#sécurité-du-compte) |
| Accueillir et encaisser un patient | [Agenda](#agenda), [Réception](#réception), [Facturation et paiements](#facturation-et-paiements) |
| Réaliser une consultation | [Dossier clinique](#dossier-clinique), [Plans de traitement et devis](#plans-de-traitement-et-devis), [Documents cliniques](#documents-cliniques) |
| Gérer le cabinet | [Caisse et dépenses](#caisse-et-dépenses), [Inventaire et consommables](#inventaire-et-consommables), [Rapports et exports](#rapports-et-exports) |
| Installer sans Internet | [Utilisation sur téléphone et hors connexion](#utilisation-sur-téléphone-et-hors-connexion) |
| Administrer plusieurs clients | [Super administration de la plateforme](#super-administration-de-la-plateforme) |
| Résoudre un problème | [Résolution des problèmes courants](#résolution-des-problèmes-courants) |

Les mots **Disponible** et **Selon module** décrivent l’état réel du logiciel. La section [Fonctions prévues mais non disponibles](#fonctions-prévues-mais-non-disponibles) évite de confondre une idée future avec une fonction utilisable.

## Sommaire

1. [Premiers pas](#premiers-pas)
2. [Profils et autorisations](#profils-et-autorisations)
3. [Tableau de bord](#tableau-de-bord)
4. [Agenda](#agenda)
5. [Réception](#réception)
6. [Patients](#patients)
7. [Dossier clinique](#dossier-clinique)
8. [Plans de traitement et devis](#plans-de-traitement-et-devis)
9. [Documents cliniques](#documents-cliniques)
10. [Facturation et paiements](#facturation-et-paiements)
11. [Caisse et dépenses](#caisse-et-dépenses)
12. [Honoraires des praticiens](#honoraires-des-praticiens)
13. [Budget et associés](#budget-et-associés)
14. [Catalogue des actes](#catalogue-des-actes)
15. [Inventaire et consommables](#inventaire-et-consommables)
16. [Stérilisation](#stérilisation)
17. [Relances patients](#relances-patients)
18. [Rapports et exports](#rapports-et-exports)
19. [Page publique et réservation en ligne](#page-publique-et-réservation-en-ligne)
20. [Portail patient](#portail-patient)
21. [Paramètres du cabinet](#paramètres-du-cabinet)
22. [Annuaire des professionnels](#annuaire-des-professionnels)
23. [Super administration de la plateforme](#super-administration-de-la-plateforme)
24. [Sécurité du compte](#sécurité-du-compte)
25. [Utilisation sur téléphone et hors connexion](#utilisation-sur-téléphone-et-hors-connexion)
26. [Parcours quotidiens recommandés](#parcours-quotidiens-recommandés)
27. [Fonctions prévues mais non disponibles](#fonctions-prévues-mais-non-disponibles)
28. [Résolution des problèmes courants](#résolution-des-problèmes-courants)

# Premiers pas

## Découvrir Cuspide et demander un essai

L’adresse principale de Cuspide ouvre une présentation publique des fonctions disponibles, du fonctionnement hors connexion et des langues prises en charge. L’aperçu du produit est composé de données fictives et ne montre aucun patient réel. Utilisez **Demander un essai** pour transmettre les informations de votre cabinet ou **Se connecter** si votre espace existe déjà.

La demande d’essai ne crée pas toujours le cabinet immédiatement : selon la configuration de la plateforme, elle arrive dans la console Cuspide pour validation ou déclenche la création automatique autorisée par le responsable de la plateforme. Le lien personnel reçu ensuite sert à choisir le mot de passe du propriétaire.

## Créer le premier cabinet

Lors d’une nouvelle installation, ouvrez **Créer un cabinet** depuis la page de connexion. Saisissez l’identité du cabinet et le compte du propriétaire. Sur un serveur local configuré en mode « première inscription uniquement », cette page se ferme dès que le premier cabinet existe ; les autres membres rejoignent ensuite le cabinet par invitation.

Après la première connexion, suivez la liste de configuration du tableau de bord : identité légale, coordonnées, tarifs réels, agenda, équipe, sécurité et page publique. Ne commencez pas la facturation réelle tant que les mentions légales et les tarifs n’ont pas été validés.

## Se connecter

1. Ouvrez l’adresse fournie par le cabinet.
2. Saisissez votre adresse courriel et votre mot de passe.
3. Si la vérification en deux étapes est activée, entrez le code de votre application d’authentification ou un code de récupération.
4. Si vous travaillez dans plusieurs cabinets, choisissez le cabinet actif.

Après plusieurs échecs, le compte ou l’adresse réseau peut être temporairement bloqué. Attendez la fin du délai indiqué avant de réessayer. Ne partagez jamais votre mot de passe ni vos codes de récupération.

## Naviguer dans le logiciel

Sur ordinateur, le menu principal se trouve à gauche. Sur téléphone, les fonctions principales sont dans la barre inférieure et les autres dans le menu **Plus**.

Les modules visibles peuvent inclure :

- Tableau de bord
- Agenda
- Réception
- Patients
- Relances
- Factures
- Honoraires
- Budget et associés
- Rapports
- Caisse
- Dépenses
- Inventaire
- Stérilisation
- Catalogue
- Paramètres

Une fonction absente du menu signifie généralement que votre rôle ne possède pas l’autorisation nécessaire.

## Comprendre les notifications et les compteurs

La cloche de notification reste visible dans l’en-tête sur téléphone et près du nom du cabinet sur ordinateur. Elle regroupe uniquement des tâches opérationnelles, sans afficher de donnée clinique ou financière sensible dans le menu.

Un compteur apparaît aussi directement à côté du module concerné :

| Compteur | Ce qu’il faut traiter |
| --- | --- |
| Agenda | Demandes de rendez-vous en ligne en attente |
| Réception | Patients arrivés ou en salle d’attente aujourd’hui |
| Relances | Rendez-vous des sept prochains jours encore à confirmer |
| Factures | Actes terminés à facturer et factures échues restant à payer |
| Honoraires | Praticiens ayant un solde payable |
| Inventaire | Stock bas, lots proches de l’expiration ou expirés |
| Stérilisation | Cycles en attente de libération |

Cliquez sur une notification ou sur le module portant le compteur pour ouvrir la liste correspondante. Le rouge indique une tâche urgente, notamment une facture échue ou un lot expiré. Les compteurs respectent vos autorisations, se mettent à jour environ chaque minute lorsque l’application est visible et sont aussi actualisés au retour dans l’application.

Un nombre est un indicateur de travail, pas une confirmation que la tâche a été accomplie. Par exemple, un patient dans la file d’attente ne signifie ni que le soin est enregistré, ni que la facture est payée.

## Changer de langue ou de cabinet

Utilisez le sélecteur de langue dans le menu latéral ou l’en-tête mobile. Le choix français, anglais ou arabe s’applique à l’interface. Si votre compte appartient à plusieurs cabinets, utilisez **Changer de cabinet** avant de consulter ou de saisir des données.

## Consulter le guide de numérotation dentaire

Le bouton en forme de dent est toujours accessible dans le menu. Il affiche la numérotation FDI des dents permanentes :

- 11 à 18 : maxillaire supérieur droit
- 21 à 28 : maxillaire supérieur gauche
- 31 à 38 : mandibule inférieure gauche
- 41 à 48 : mandibule inférieure droite

# Profils et autorisations

Les rôles sont des ensembles d’autorisations. Le propriétaire peut créer des rôles personnalisés dans **Paramètres > Rôles** et attribuer plusieurs rôles à la même personne dans **Paramètres > Équipe**. Leurs autorisations se cumulent automatiquement : la personne ne change jamais de rôle pendant son travail et ne voit que les données et actions ainsi autorisées.

| Profil courant | Fonctions principales |
| --- | --- |
| Propriétaire ou gérant | Toutes les fonctions du cabinet, équipe, rôles, sécurité, finances et paramètres |
| Chirurgien-dentiste | Dossiers cliniques, signature, actes, plans de traitement, agenda, facturation courante et validation de stérilisation |
| Praticien | Dossiers cliniques partagés, notes, actes, agenda et facturation courante dans un cabinet médical |
| Hygiéniste | Dossiers cliniques, actes, notes signées, questionnaires et conversion des actes planifiés |
| Assistant dentaire | Patients, agenda, clinique, documents, relances et gestion de la stérilisation |
| Assistant clinique | Patients, agenda, documents et tâches cliniques autorisées dans un cabinet médical |
| Réceptionniste | Patients, agenda, accueil, demandes de réservation, devis, factures, paiements et caisse |
| Comptable | Lecture financière, dépenses, caisse, rapports financiers et exports |
| Stock et stérilisation | Inventaire, commandes, consommables et cycles de stérilisation |
| Administrateur technique | Comptes, paramètres et sécurité sans accès automatique aux données patients ou cliniques |

Les noms de rôles ne donnent pas les droits à eux seuls. L’union des autorisations de tous les rôles attribués détermine chaque action.

Dans **Paramètres > Équipe**, choisissez aussi au moins une **Spécialité attribuée** lors de l’invitation, puis ajustez
ce périmètre avec les rôles si nécessaire. Une personne ne peut recevoir que les spécialités actives du cabinet. Le
propriétaire conserve toujours toutes les spécialités du cabinet afin de pouvoir administrer chaque espace.

## Modules inclus dans l’offre du cabinet

Deux contrôles s’appliquent toujours : le cabinet doit avoir le module commercial et la personne doit avoir l’autorisation correspondante. Le propriétaire peut gérer les rôles, mais seul l’opérateur de la plateforme attribue les modules achetés.

| Module | Fonctions principales | État |
| --- | --- | --- |
| Base | Patients, agenda interne, réception, catalogue, équipe et sécurité | Disponible pour tous les cabinets |
| Réservation en ligne | Liens publics, créneaux et validation des demandes | Selon module |
| Clinique avancée | Questionnaire, notes, documents, plans et parcours de soins ; odontogramme pour la dentisterie | Selon module |
| Facturation | Factures, paiements, caisse, dépenses et honoraires | Selon module |
| Rapports | Activité, finances, créances, acquisition et exports | Selon module |
| Inventaire | Articles, lots, commandes, consommables et rappels de lot | Selon module |
| Stérilisation | Cycles, libération, sachets et traçabilité patient | Selon module |
| Relation patient | Relances, portail, parcours et partage consenti | Selon module |
| Rappels WhatsApp | Envoi automatique la veille et suivi de livraison | Selon module et configuration Meta |
| Multi-sites | Sites distincts avec agenda, fauteuils ou salles, horaires et caisse | Selon module |

Le module commercial **Laboratoire** est réservé dans la plateforme, mais le suivi complet des travaux de laboratoire n’est pas encore disponible dans l’application. Il ne doit pas être vendu comme fonction opérationnelle.

## Spécialités du cabinet

Un cabinet peut exercer une ou plusieurs spécialités. Elles sont choisies à l’inscription puis gérées par l’opérateur de
la plateforme. Une spécialité active ajoute uniquement ses outils autorisés : par exemple, la dentisterie affiche le
guide FDI et l’odontogramme. La retirer masque ces outils sans supprimer l’historique clinique.

Chaque personne doit aussi posséder l’autorisation du module. Les données de sécurité partagées — allergies, médicaments
et antécédents médicaux signalés — restent visibles dans les espaces cliniques autorisés, quelle que soit la spécialité.
Dans l’agenda, le logiciel dit **Fauteuil** pour un cabinet dentaire, **Salle de consultation** pour un cabinet médical et
**Fauteuil ou salle** pour un cabinet qui exerce les deux.

Si votre compte a plusieurs spécialités, utilisez **Spécialité active** sous le nom du cabinet. Ce choix adapte les outils
cliniques visibles — par exemple le guide FDI en dentisterie — sans changer vos rôles ni vos autorisations. Il est conservé
sur l’appareil. Les pages partagées comme les patients, l’agenda et la facturation restent communes ; les services et la
base de données refusent toujours une spécialité qui ne vous a pas été attribuée.

# Tableau de bord

Le tableau de bord présente uniquement des données réelles du cabinet :

- visites, actes et patients vus aujourd’hui ;
- activité clinique récente ;
- patients récemment ajoutés ;
- étapes de configuration du cabinet ;
- avertissement si des tarifs de démonstration doivent encore être remplacés.

Cliquez sur une carte ou une ligne pour ouvrir le module ou le dossier concerné. Le bouton **Nouveau patient** permet de commencer directement une inscription si votre rôle l’autorise.

# Agenda

## Afficher l’agenda

Ouvrez **Agenda**, puis choisissez :

- une date ;
- la vue jour ou semaine ;
- un praticien si plusieurs sont disponibles.

La vue jour regroupe les rendez-vous par praticien. La vue semaine couvre le dimanche au samedi. Les horaires, absences et fermetures configurés dans les paramètres servent de référence.

Chaque praticien possède aussi un repère couleur distinct dans les vues jour et semaine. Pour le modifier, ouvrez **Agenda > Réglages de l’agenda**, puis **Couleurs des praticiens**, choisissez une couleur dans la palette et enregistrez. Ce repère identifie le praticien ; il ne remplace jamais la couleur d’état du rendez-vous (confirmé, en attente, terminé, etc.). Seules les personnes autorisées à gérer les réglages du cabinet peuvent le changer.

## Créer un rendez-vous

1. Cliquez sur **Nouveau rendez-vous** ou sur un créneau disponible.
2. Recherchez le patient par nom, numéro ou téléphone.
3. Choisissez le praticien, le type de rendez-vous, la date, l’heure, la durée et le fauteuil ou la salle si nécessaire.
4. Enregistrez.

Le logiciel refuse les chevauchements pour le patient, le praticien ou le fauteuil (ou la salle). Un rendez-vous placé en dehors des heures de travail ou pendant une absence demande une confirmation explicite lorsque cette exception est permise.

## Gérer un rendez-vous

Ouvrez le rendez-vous pour :

- le confirmer ;
- le déplacer ;
- l’annuler avec un motif ;
- le marquer absent ;
- ouvrir le dossier patient ;
- démarrer les actions de consultation depuis la réception.

Un déplacement vérifie de nouveau la disponibilité et remet la confirmation à l’état approprié.

## Remplir un créneau annulé avec la liste d’attente

Ouvrez **Agenda > Liste d’attente**. Cette page réunit les patients qui souhaitent venir plus tôt et les créneaux
réellement libérés par une annulation, un déplacement, une absence future ou une annulation WhatsApp.

1. Dans **Ajouter une demande**, choisissez le patient puis indiquez ses préférences réelles : praticien, site, type de
   rendez-vous, jours, plage horaire, durée et priorité. Une préférence laissée vide accepte toutes les possibilités.
2. Lorsqu’un créneau se libère, le compteur de l’Agenda et les notifications signalent uniquement les créneaux qui ont
   au moins un patient correspondant. Le logiciel ne contourne jamais une préférence enregistrée.
3. Dans le créneau, choisissez le patient puis **WhatsApp** ou **SMS** et la durée de validité. Créez l’offre, copiez le
   lien ou ouvrez directement l’application de messagerie pour l’envoyer.
4. Le patient ouvre le lien privé et accepte. Le premier à accepter obtient immédiatement un rendez-vous confirmé ; les
   autres voient que le créneau a déjà été pris. Les contraintes de l’agenda empêchent deux réservations concurrentes.
5. Retirez une demande si le patient ne souhaite plus attendre. Une demande acceptée ou retirée reste dans la
   traçabilité ; elle n’est pas supprimée.

Le rapport d’activité affiche la taille active de la liste, les offres créées, les offres acceptées et les créneaux
réattribués pour la période. Un lien expiré ne réserve aucun créneau et peut être remplacé par une nouvelle offre.

## Traiter les demandes en ligne

Ouvrez **Agenda > Demandes** pour voir les demandes reçues depuis un lien de réservation.

Pour une demande :

1. Vérifiez l’identité et les coordonnées.
2. Si le motif, le praticien ou le créneau doit changer, cliquez sur **Modifier la demande**, corrigez-la puis enregistrez. Le patient voit le créneau mis à jour sur son lien de suivi.
3. Sélectionnez un patient existant ou créez une nouvelle fiche après contrôle des doublons.
4. Vérifiez que le créneau est toujours libre.
5. Approuvez pour créer le rendez-vous, ou refusez avec un motif compréhensible par le patient.

Une modification reste une proposition : la demande en ligne n’est jamais un rendez-vous confirmé avant l’approbation du cabinet. La disponibilité est vérifiée une dernière fois au moment de l’approbation.

## Créer un lien de réservation

Depuis la page des demandes, créez un lien public, copiez-le et transmettez-le au patient. Vous pouvez désactiver un lien qui ne doit plus servir. Les créneaux proposés respectent les horaires, absences, rendez-vous existants, délai minimal et horizon configurés.

# Réception

La réception affiche la file du jour et son état opérationnel. Le parcours avance dans un seul sens :

1. arrivé ;
2. en attente ;
3. en soins ;
4. terminé.

À chaque étape, utilisez l’action correspondante. Depuis un rendez-vous en soins ou terminé, les raccourcis permettent d’ajouter un acte ou de préparer la facturation. Une erreur de statut ne doit pas être corrigée en inventant un nouveau rendez-vous ; signalez-la à un responsable autorisé.

Le cabinet appelle les patients par leur nom : aucun ticket n’est créé ni remis à l’arrivée. L’écran **Salle d’attente**
affiche uniquement les noms des patients attendus aujourd’hui et, après l’appel, le fauteuil ou la salle de destination.
Il ne montre ni téléphone, ni numéro patient, ni motif de priorité, ni information clinique. L’écran reste protégé par la
connexion du cabinet et ne doit pas être diffusé sur Internet.

# Patients

## Rechercher un patient

Ouvrez **Patients** et utilisez la recherche par :

- nom français ou arabe ;
- numéro patient ;
- téléphone.

Les numéros de téléphone sont normalisés pour retrouver différentes écritures du même numéro. Les patients archivés restent traçables selon les filtres disponibles.

## Créer une fiche patient

1. Cliquez sur **Nouveau patient**.
2. Saisissez l’identité, les noms en arabe si nécessaires, le sexe, la date de naissance ou l’âge approximatif.
3. Ajoutez les coordonnées, l’adresse, la langue préférée et le contact d’urgence.
4. Renseignez la source d’acquisition et, pour une recommandation, le patient référent.
5. Vérifiez l’avertissement de doublon.
6. Confirmez la création seulement si la personne n’existe pas déjà.

La langue préférée sert notamment aux messages de relance et à certains documents destinés au patient.

## Importer une liste de patients

Ouvrez **Patients > Importer** pour charger un fichier CSV ou XLSX.

1. Téléchargez le modèle si nécessaire.
2. Choisissez le fichier.
3. Associez chaque colonne du fichier au champ correspondant.
4. Vérifiez l’aperçu, les erreurs et les doublons.
5. Confirmez l’importation.

Le fichier n’est pas conservé par le logiciel. Les mêmes contrôles sont exécutés de nouveau au moment de l’importation.

## Comprendre le dossier patient

L’en-tête reste visible avec l’identité, le numéro patient, l’âge, le praticien, les contacts et les alertes importantes. Les actions peuvent inclure **Ajouter un acte**, **Facturer**, **Modifier**, **Stérilisation** et **Archiver**.

Le dossier est organisé en onglets :

- **Aperçu** : prochain rendez-vous, plans de traitement actifs et solde ;
- **Détails** : coordonnées, identité, contact d’urgence et provenance ;
- **Santé** : questionnaire médical et validation clinique ;
- **Clinique** : historique, odontogramme et notes ;
- **Documents** : images et fichiers cliniques ;
- **Traitements** : plans et devis ;
- **Finances** : compte patient, factures, paiements et crédits disponibles.

## Modifier, archiver ou restaurer

Utilisez **Modifier** pour corriger les renseignements administratifs. Si une autre personne a modifié la fiche entre-temps, rechargez les données avant de recommencer.

L’archivage retire le patient des parcours courants sans supprimer son historique. Utilisez **Restaurer** pour le rendre actif. Le logiciel ne supprime pas les traces cliniques ou financières pour corriger une erreur.

## Gérer les alertes

Dans le panneau des alertes, ajoutez une information clinique avec son niveau : information, avertissement ou critique. Une réponse au questionnaire médical ne devient une alerte que lorsqu’un clinicien la promeut explicitement.

# Dossier clinique

## Utiliser la séance clinique guidée

Depuis le dossier patient, cliquez sur **Ouvrir la séance** pour regrouper les vérifications du jour dans un seul écran :

1. alertes et dernier questionnaire médical ;
2. soins acceptés restant à réaliser ;
3. actes réellement réalisés aujourd’hui ;
4. odontogramme et documents récents ;
5. note clinique à terminer et signer ;
6. consommables et traçabilité de stérilisation ;
7. consignes après-soins dans la langue du patient.

Les repères de la séance indiquent ce qui mérite une vérification, mais ne signent rien et ne remplacent pas le jugement clinique. Chaque action reste enregistrée dans son module d’origine. Une fiche archivée ou inactive est consultable seulement selon les droits affichés.

## Questionnaire médical

Dans l’onglet **Santé** :

1. choisissez le mode de saisie par le personnel, le portail patient ou une tablette sécurisée ;
2. complétez les réponses sans transformer une absence de réponse en « non » ;
3. faites réviser la nouvelle version par un clinicien ;
4. marquez-la révisée ou sans changement ;
5. créez une alerte seulement si une réponse le justifie.

Un lien tablette est temporaire, utilisable une seule fois et limité au questionnaire du patient. Les modèles de questionnaire sont gérés dans **Paramètres > Questionnaire médical** et doivent être approuvés avant utilisation.

## Formulaires patient et consentement numérique

Les formulaires généraux complètent le questionnaire médical. Ils servent à préparer une admission, recueillir une
information clinique structurée ou faire signer un consentement dont le texte doit rester exactement traçable.

### Créer et publier un modèle

1. Ouvrez **Paramètres > Formulaires patient**.
2. Choisissez **Admission**, **Clinique** ou **Consentement**.
3. Rédigez le titre, le contexte et chaque champ en français. Ajoutez les versions anglaise et arabe lorsque le cabinet
   les utilise. Pour un consentement, saisissez aussi le texte exact présenté avant la signature.
4. Donnez à chaque champ un identifiant stable, puis choisissez une réponse oui/non ou un texte libre.
5. Enregistrez la version. Elle reste en brouillon et ne peut pas encore être affectée.
6. Une personne autorisée vérifie le texte puis clique sur **Publier**.

Un modèle publié n’est jamais réécrit. Pour modifier son contenu, utilisez **Nouvelle version** : l’ancienne version reste
attachée aux documents déjà complétés jusqu’à la publication de la nouvelle rédaction.

### Affecter et faire compléter un formulaire

1. Ouvrez le dossier du patient, puis **Formulaires**.
2. Choisissez un modèle publié, une échéance facultative et une note interne, puis affectez-le.
3. Faites-le compléter directement par le personnel, ou créez un lien tablette. Le lien expire après 30 minutes, ne montre
   que ce formulaire et ne fonctionne qu’une fois.
4. Pour un consentement, le patient saisit son nom et confirme la déclaration. Le témoin est facultatif. Une personne
   disposant du droit de signature clinique ajoute ensuite la signature du personnel si le protocole du cabinet l’exige.

Le tableau du patient distingue les formulaires à faire, terminés et annulés. Une affectation encore ouverte peut être
annulée avec un motif; un document déjà complété ne peut pas être effacé ni remis en brouillon.

### Corriger, retirer et fournir la preuve

- **Corriger** crée une nouvelle affectation reliée au document d’origine. Lorsque la correction est complétée, les deux
  versions restent visibles avec leur lien; l’original n’est pas modifié.
- **Retirer** ajoute la date, l’auteur et le motif du retrait. Les signatures et le contenu historique sont conservés.
- **Imprimer** ouvre le document signé dans une mise en page prévue pour l’impression ou l’enregistrement en PDF.
- **Exporter la preuve** télécharge le contenu structuré, la version exacte du modèle, les signatures, les événements et
  les empreintes SHA-256. Utilisez cet export pour un contrôle ou une demande de preuve, sans le modifier.

Les noms saisis constituent une signature électronique simple interne au logiciel; le cabinet doit confirmer que ce mode
de consentement répond aux règles applicables à l’acte et au pays. Pour une exigence supérieure, conservez aussi la preuve
d’identité ou la procédure externe imposée par le cabinet.

## Ajouter un acte réalisé

Depuis le dossier patient, cliquez sur **Ajouter un acte**.

1. Choisissez la date et le praticien.
2. Recherchez l’acte dans le catalogue ou utilisez les favoris et récents.
3. Indiquez la quantité.
4. Sélectionnez la dent et les faces si l’acte l’exige.
5. Vérifiez le prix proposé.
6. Si vous modifiez un prix contrôlé, saisissez le motif et l’approbateur demandé.
7. Enregistrez l’acte réalisé.

Le nom, le code et le prix sont copiés dans l’historique au moment de l’enregistrement. Une modification future du catalogue ne change donc pas les soins déjà enregistrés.

## Corriger un acte

Un acte réalisé n’est pas effacé. Utilisez la fonction d’annulation ou de correction avec un motif, puis saisissez le bon acte si nécessaire. Cette méthode conserve la traçabilité clinique, financière et de stock.

## Utiliser l’odontogramme

Cette fonction apparaît uniquement lorsque la spécialité **Chirurgie dentaire** est active et que votre rôle possède son
autorisation. Dans l’onglet **Clinique** :

1. sélectionnez une dent permanente selon la numérotation FDI ;
2. choisissez le constat et, si nécessaire, les faces ;
3. ajoutez le constat ;
4. résolvez-le ou corrigez-le par un nouvel événement lorsque la situation change.

Les constats sont conservés avec leur historique. Les actes liés peuvent apparaître avec la dent et la date correspondantes.

## Rédiger et signer une note clinique

1. Créez une note brouillon, éventuellement à partir d’un modèle.
2. Saisissez le contenu clinique et les références utiles.
3. Révisez le brouillon.
4. Signez lorsque le contenu est définitif.

Une note signée est immuable. Pour ajouter ou corriger une information, créez un amendement lié à la note. La chaîne d’intégrité permet de détecter une modification anormale.

# Plans de traitement et devis

## Créer un plan

Dans l’onglet **Traitements**, cliquez sur **Nouveau plan**.

1. Donnez un titre clair.
2. Ajoutez les actes proposés depuis le catalogue.
3. Renseignez quantité, dent, faces et prix autorisé.
4. Vérifiez le total.
5. Enregistrez la version.

Chaque version conserve ses propres actes et tarifs. Une révision ne remplace pas l’ancienne version.

## Proposer et enregistrer la décision

Proposez la version au patient, puis enregistrez son acceptation ou son refus sur cette version exacte. Si le plan change après la décision, créez une révision et demandez une nouvelle décision.

## Imprimer un devis

Ouvrez le plan puis **Imprimer le devis**. Choisissez :

- français ;
- arabe avec mise en page droite à gauche ;
- bilingue français et arabe.

Utilisez la fonction d’impression du navigateur pour imprimer ou enregistrer le document en PDF.

## Convertir les actes acceptés

Lorsqu’un soin accepté est réalisé, utilisez l’action de conversion pour créer l’acte clinique correspondant. Un même élément accepté ne peut être converti qu’une fois.

## Créer un échéancier

Pour un devis accepté, créez les échéances dont la somme correspond au total. Chaque encaissement d’échéance devient un acompte dans le compte patient. Un échéancier déjà encaissé ne se remplace pas librement ; créez une nouvelle version seulement selon les règles affichées.

La fenêtre **Créer un échéancier** propose d’abord les formules du cabinet côte à côte : paiement comptant, ou acompte puis 3, 6, 10, 12, 18 ou 24 mensualités dans la limite des règles du cabinet. Chaque formule indique les montants exacts et la date du dernier paiement ; un clic remplit les échéances, que vous pouvez ensuite ajuster. Aucun frais ni intérêt n’est ajouté : chaque formule totalise exactement le montant du devis.

### Faire signer l’accord de financement

Après avoir vérifié les dates et les montants avec le patient, cliquez sur **Faire signer l’accord** dans le plan de traitement. Choisissez le français, l’arabe ou la version bilingue, puis :

1. laissez le patient ou son représentant relire le texte et toutes les échéances affichées ;
2. saisissez le nom exact du signataire ;
3. précisez son lien avec le patient s’il s’agit d’un parent, tuteur ou représentant ;
4. ajoutez le nom d’un témoin si nécessaire ;
5. cochez la confirmation de lecture, puis cliquez sur **Signer et figer l’accord**.

La signature fige le cabinet, le patient, la version du devis, le total, chaque date, chaque montant, le texte accepté, la langue et l’identité du membre de l’équipe qui l’a enregistrée. Une empreinte SHA-256 permet de vérifier cette preuve. Utilisez ensuite **Imprimer l’accord** pour remettre une copie papier ou PDF au patient.

Un échéancier signé ne peut plus être remplacé. Les paiements restent des opérations séparées et doivent toujours avoir leur propre reçu. L’accord organise les dates de paiement ; il ne remplace ni le consentement aux soins ni une facture.

### Suivre un échéancier en retard

La fiche du devis affiche l'**état de l'échéancier** : à jour, échéance aujourd'hui, en retard ou soldé, avec le montant encaissé, le reste à payer et, en cas de retard, le montant en retard et le nombre de jours. Le bouton **Suivre le retard dans les relances** ouvre l'onglet **Échéances** des relances, qui liste les échéances en retard avec leurs jours de retard ; une notification signale aussi les échéances en retard.

Depuis la carte d'une échéance, **Noter une promesse** enregistre la date et le montant promis par le patient, avec une note administrative ; le contact est noté en même temps. Une promesse ne vaut jamais paiement : seul un encaissement réduit le reste dû. Si la date promise passe sans paiement, l'échéance revient dans la liste comme **promesse non tenue**. Une promesse peut être modifiée ou retirée avec un motif ; l'historique est conservé.

### Règles de financement du cabinet

Dans **Paramètres > Financement des soins**, le propriétaire fixe l’**acompte minimum** (0 à 90 % du devis, quand il est payé en plusieurs fois) et la **durée maximale** (le dernier paiement tombe au plus tard 1 à 24 mois après la date du jour). La page montre un exemple pour un devis de 100 000 DA. Un échéancier qui ne respecte pas ces règles est refusé ; un paiement unique reste toujours possible. Les frais de financement ne sont pas proposés tant que les règles locales n’ont pas été validées.

# Documents cliniques

## Ajouter une image ou un document

Dans l’onglet **Documents** :

1. choisissez un fichier ou utilisez la caméra du téléphone ;
2. sélectionnez le type et ajoutez un libellé utile ;
3. envoyez le fichier ;
4. vérifiez qu’il apparaît dans le dossier.

Les formats reconnus incluent les images JPEG, PNG et WebP, ainsi que PDF et DICOM. Le serveur vérifie le contenu réel du fichier et conserve une empreinte d’intégrité. La taille maximale est de 20 Mo.

## Consulter et comparer

Ouvrez un fichier pour le consulter. Chaque consultation est contrôlée et journalisée. Pour un suivi visuel, créez une paire avant et après à partir de deux images du même patient.

Les fichiers restent privés sur le serveur du cabinet et sont inclus dans les sauvegardes. Il n’existe actuellement ni annotation ni mesure intégrée, et le logiciel n’offre pas encore de visualiseur DICOM spécialisé.

# Facturation et paiements

## Facturer rapidement les actes terminés

Ouvrez **Factures** : la zone **Actes prêts à facturer** regroupe les patients ayant au moins un acte terminé qui n’apparaît encore sur aucune facture. Chaque ligne indique le nombre d’actes et la période concernée. Cliquez sur **Facturer maintenant** pour ouvrir directement la préparation de facture du bon patient.

Le compteur du menu **Factures** inclut aussi ces actes. Il n’est donc pas nécessaire d’ouvrir chaque dossier patient pour retrouver ce qui reste à facturer. Vérifiez néanmoins les actes, dates, quantités, praticiens et tarifs avant d’émettre le document.

## Créer et émettre une facture

Depuis le dossier patient, cliquez sur **Facturer**.

1. Sélectionnez les actes réalisés non encore facturés.
2. Vérifiez les lignes, quantités, dates et montants.
3. Créez le brouillon.
4. Contrôlez les coordonnées de l’émetteur et du patient.
5. Émettez la facture.

Une facture émise reçoit un numéro annuel et devient immuable. Une erreur se corrige par annulation autorisée, avoir ou nouveau document selon le cas, jamais par modification silencieuse.

## Consulter les factures

Ouvrez **Factures** pour rechercher et filtrer les documents. Une facture peut être en brouillon, émise, partiellement payée, payée ou annulée. Ouvrez-la pour voir ses lignes, son solde, les paiements appliqués et les actions disponibles.

## Enregistrer un paiement

Depuis la facture ou le compte patient :

1. saisissez le montant et la date ;
2. choisissez le mode de paiement ;
3. ajoutez une référence si utile ;
4. confirmez l’encaissement ;
5. imprimez le reçu si demandé.

Le paiement est appliqué aux factures selon l’action choisie. Un paiement supérieur au montant dû ou un acompte reste en crédit non affecté dans le compte patient.

## Utiliser un acompte

Enregistrez un acompte avant facturation ou depuis un échéancier. Lorsqu’une facture est créée, appliquez le crédit disponible sans créer un second reçu. Le solde du compte distingue les sommes dues et le crédit non affecté.

## Corriger un paiement

Selon votre autorisation, vous pouvez :

- annuler un paiement saisi par erreur, ce qui rouvre les soldes ;
- rembourser seulement la partie encore disponible ;
- émettre un avoir sans dépasser la partie admissible de la facture.

Chaque correction garde l’historique du document d’origine.

## Imprimer les documents financiers

Les factures, reçus, devis et relevés de compte peuvent être imprimés en français, en arabe ou en version bilingue. Le choix de langue dans l’écran d’impression ne modifie pas les données financières.

Pour un relevé patient, ouvrez l’onglet **Finances**, puis **Imprimer le relevé**. Le relevé récapitule les factures, paiements, avoirs, remboursements et le solde de clôture.

# Caisse et dépenses

## Ouvrir et clôturer la caisse

Ouvrez **Caisse** pour la journée concernée.

1. Saisissez le fond d’ouverture.
2. Le logiciel calcule l’espèce théorique à partir des encaissements, remboursements, dépenses et mouvements en espèces.
3. Comptez l’espèce réelle.
4. Saisissez un motif si un écart existe.
5. Clôturez puis faites approuver si le rôle du cabinet l’exige.

Les paiements par carte ou virement ne sont pas ajoutés à l’espèce attendue. Après la clôture, les nouvelles écritures d’espèces sur cette date sont bloquées.

Pendant une session ouverte, utilisez **Entrée** ou **Sortie de caisse** pour un mouvement d’espèces qui n’est ni un paiement patient ni une dépense. Indiquez toujours son motif. Une session clôturée peut être imprimée et reste visible dans l’historique des derniers jours.

## Enregistrer une dépense

Ouvrez **Dépenses** pour :

- choisir une catégorie prédéfinie ;
- saisir le fournisseur, créé automatiquement s’il est nouveau ;
- créer une dépense avec date, montant, mode et note ;
- la marquer payée ;
- l’annuler selon les règles affichées.

Une dépense en espèces entre dans le calcul de caisse. Les pièces jointes, dépenses récurrentes et soldes fournisseurs ne sont pas encore disponibles.

# Honoraires des praticiens

Pour les cabinets où plusieurs praticiens travaillent au pourcentage. Seul le propriétaire configure et voit les honoraires de tous ; chaque praticien voit uniquement les siens (menu **Honoraires**).

## Tarifs et honoraires de chaque praticien

Dans **Honoraires > Configuration**, indiquez le pourcentage par défaut de chaque praticien, puis ouvrez **Tarifs et honoraires** : pour chaque prestation du catalogue, saisissez le tarif propre à ce praticien et ses honoraires (en % du tarif ou en montant fixe). Une case vide garde le tarif du catalogue ou son pourcentage par défaut. La colonne « Gagne par acte » montre le résultat avant d’enregistrer chaque ligne.

Quand un praticien enregistre un acte, son tarif s’applique automatiquement et il ne peut pas le modifier : seul le propriétaire change les prix.

## Ce qui est calculé

À l’émission de la facture, la part du praticien est figée pour chaque ligne (une modification ultérieure des règles ne change pas le passé). Pour les prothèses, cochez dans le catalogue « Déduire les frais de laboratoire » : les frais de labo saisis à la facturation sont alors retirés avant le calcul. La part « encaissée » suit ce que le patient a réellement payé, après avoirs éventuels.

## Verser, corriger, clôturer

**Enregistrer un versement** indique la somme remise au praticien ; en espèces, elle sort de la caisse du jour. Un versement erroné s’annule (il reste visible, barré). **Corriger** ajoute une ligne de correction sur un acte. **Clôturer un mois** le rend définitif : ce qui arrive ensuite compte dans le mois en cours. **Anciennes factures** permet d’attribuer, une par une, les lignes facturées avant l’activation des honoraires.

# Budget et associés

Le menu **Budget et associés** est visible au propriétaire et, pour la partie budget, au comptable. Il réunit le pilotage mensuel et les distributions approuvées sans les confondre avec la comptabilité légale.

## Préparer et suivre un budget mensuel

1. Choisissez le mois.
2. Cliquez sur **Créer ou réviser le budget**.
3. Saisissez l’objectif de chiffre d’affaires et les montants prévus par catégorie de dépense.
4. Enregistrez. Toute modification crée une nouvelle révision ; le passé n’est pas écrasé.

Le tableau compare le budget avec les écritures réelles : factures moins avoirs, encaissements moins remboursements, dépenses non annulées et honoraires des praticiens corrigés des avoirs. Le **solde de gestion** est un indicateur interne. Il peut exclure des impôts, amortissements, coûts de stock, charges sociales ou écritures qui n’ont pas encore été enregistrées ; il ne constitue donc pas un bénéfice comptable.

## Configurer les associés et leurs parts

Le propriétaire ouvre **Associés et parts**, indique la date d’effet, puis ajoute chaque associé et son pourcentage. Le total doit être exactement de 100 %. Une modification crée une nouvelle version : les distributions déjà enregistrées conservent les noms et parts qui s’appliquaient au moment de leur décision.

## Enregistrer et payer une distribution

Une distribution ne doit être créée qu’après validation du montant légalement distribuable par les personnes compétentes :

1. Cliquez sur **Nouvelle distribution**.
2. Indiquez la période concernée, la date d’approbation, le montant et la référence de la décision (procès-verbal, décision des associés ou référence du comptable).
3. Le logiciel répartit exactement le montant selon les parts en vigueur, y compris les centimes d’arrondi.
4. Pour chaque associé, enregistrez un ou plusieurs versements par virement, chèque ou autre moyen traçable.
5. Un versement erroné s’annule par une contre-écriture ; il n’est jamais supprimé.

Le logiciel empêche de payer plus que l’allocation d’un associé. Il ne décide pas si le bénéfice est juridiquement distribuable et ne remplace pas la validation fiscale, comptable ou juridique locale.

# Catalogue des actes

Le catalogue contient les actes proposés dans les soins, devis et factures.

Pour chaque acte, vous pouvez selon vos droits :

- rechercher par code, nom ou catégorie ;
- voir les noms français, anglais et arabe ;
- modifier le tarif par défaut ;
- consulter l’historique des prix ;
- indiquer si une dent ou des faces sont requises ;
- gérer les favoris et retrouver les actes récemment utilisés.

Remplacez les prix de démonstration avant l’utilisation réelle. Un nouveau tarif ne modifie jamais les actes, devis ou factures déjà enregistrés.

# Inventaire et consommables

## Lire le tableau de stock

Ouvrez **Inventaire** pour voir :

- le nombre d’articles ;
- les stocks sous le minimum ;
- les lots proches de leur expiration ;
- les lots expirés ;
- le détail par article, lot et établissement.

Le stock est calculé à partir des mouvements. Il n’est pas remplacé manuellement par un total.

## Créer un article et recevoir un lot

1. Créez l’article avec son code interne, nom, catégorie, unité et seuil minimal.
2. Enregistrez une réception avec l’établissement, le numéro de lot, la date de réception, la date d’expiration et la quantité.
3. Vérifiez que le lot apparaît dans le tableau.

## Consommer ou ajuster le stock

Enregistrez une sortie pour l’usage courant. La sélection automatique utilise d’abord les lots qui expirent le plus tôt, sans utiliser un lot expiré. Une sortie ne peut pas rendre un lot négatif.

Pour une correction, créez un mouvement d’ajustement avec le motif exact. Ne tentez pas de modifier un mouvement ancien.

## Scanner un code

Utilisez le scanner pour lire un EAN, GTIN, Code 128, QR code ou Data Matrix, ou saisissez le code avec un lecteur USB. Lorsque le navigateur prend en charge la caméra, l’image reste traitée localement. Les codes GS1 peuvent remplir le produit, le lot et la date d’expiration.

Un code erroné est désactivé, puis le bon code est ajouté. Il n’est pas réattribué à un autre produit.

## Gérer les commandes fournisseurs

1. Créez une commande avec le fournisseur, l’établissement, la date et les articles.
2. Enregistrez les quantités reçues sur chaque ligne.
3. Pour chaque réception, confirmez le lot et l’expiration.
4. La commande passe de commandée à partiellement reçue, puis reçue.

Le logiciel empêche de recevoir plus que la quantité commandée.

## Configurer les consommables par acte

Ouvrez **Inventaire > Consommables**. Associez à chaque acte du catalogue les articles et quantités normalement utilisés.

Deux modes sont possibles :

- **Suggestion** : le soin crée une consommation en attente qu’un membre confirme ou ignore avec un motif ;
- **Automatique** : le soin consomme immédiatement les lots disponibles selon la règle du premier lot expirant.

Un manque de stock ne bloque jamais l’enregistrement du soin. La consommation reste en attente pour traitement.

## Tracer un lot et gérer un rappel

Cliquez sur un numéro de lot pour voir ses mouvements, les actes et patients associés, ainsi que les usages manuels non rattachés à un patient. Utilisez l’export de traçabilité pour préparer un rappel. L’accès aux identités patient exige l’autorisation correspondante.

Les suggestions de réapprovisionnement sont expliquées par l’usage récent, le seuil minimal, le stock utilisable, les commandes ouvertes et l’activité future de l’agenda. Elles restent des suggestions à vérifier par le personnel.

# Stérilisation

## Configurer le matériel

Ouvrez **Stérilisation** pour ajouter :

- les stérilisateurs ;
- les ensembles d’instruments ;
- leur établissement de rattachement.

Un équipement incorrect est désactivé au lieu d’être supprimé.

## Enregistrer un cycle

1. Choisissez le stérilisateur, le programme, la date et l’heure.
2. Saisissez les paramètres physiques et les résultats des indicateurs.
3. Ajoutez les ensembles présents dans la charge.
4. Enregistrez le cycle.

Le cycle commence **En attente de libération**. L’enregistrement ne certifie pas automatiquement la charge.

## Libérer, refuser ou rappeler

Une personne possédant l’autorisation de libération examine le cycle :

- **Libérer** si les contrôles sont conformes ;
- **Échouer** si un indicateur est non conforme ;
- **Rappeler** une charge précédemment libérée lorsqu’un résultat ultérieur l’exige.

Un indicateur biologique en attente peut être complété une seule fois. Un résultat négatif sur une charge libérée déclenche son rappel.

## Créer et utiliser les sachets

Depuis le cycle libéré, créez les sachets et imprimez leurs étiquettes Code 128. Un sachet ne peut être associé à un patient que s’il est libéré, non expiré et non jeté.

Depuis le dossier patient, utilisez **Stérilisation** pour associer un sachet au patient et, si nécessaire, à l’acte exact. Une association incorrecte est annulée avec un motif, sans effacer la trace.

# Relances patients

Ouvrez **Relances** pour préparer les contacts suivants :

- rappel de rendez-vous ;
- conseils après une visite ;
- demande d’avis ;
- remerciement après une recommandation ;
- rappel périodique ;
- traitement inachevé ;
- devis en attente ;
- absence à un rendez-vous.

## Préparer et envoyer un message

1. Ouvrez la carte de relance.
2. Vérifiez le motif, la date source et le numéro du patient.
3. Relisez le message dans la langue préférée du patient.
4. Ouvrez WhatsApp, SMS ou l’appel téléphonique.
5. Envoyez le message depuis votre appareil.
6. Enregistrez le résultat du contact : préparé, reporté, refusé ou autre état proposé.

Le logiciel prépare le message mais ne peut pas confirmer que WhatsApp ou le téléphone l’a réellement envoyé. Les messages n’incluent pas automatiquement de diagnostic, d’acte ou de numéro de dent.

## Rappels WhatsApp automatiques

Avec le module « Rappels WhatsApp », le cabinet n’a plus à envoyer les rappels lui-même : chaque jour vers 16 h, chaque patient ayant un rendez-vous le lendemain reçoit un message WhatsApp avec la date, l’heure et le téléphone du site. Le propriétaire l’active dans **Paramètres > Rappels WhatsApp** (le téléphone du cabinet doit être renseigné) et peut s’envoyer un message de test. Les patients qui ont refusé les messages ne reçoivent rien ; un rendez-vous déplacé reçoit un nouveau rappel. L’écran montre les derniers rappels (envoyé, reçu, lu, échec) et la carte de rappel du jour dans **Relances** indique quand le message est déjà parti.

Quand les réponses rapides sont activées par l’opérateur de la plateforme, le patient peut choisir **Confirmer**,
**Annuler** ou **Changer de date** dans WhatsApp. Une confirmation ou une annulation valable met le rendez-vous à jour
automatiquement et laisse une trace d’audit. Une demande de changement ou un message libre apparaît dans
**Relances > Réponses WhatsApp** et dans le compteur de notifications ; la réception le traite puis choisit
**Marquer comme traité**. Le mot STOP (ainsi que ARRÊT, ARRET ou توقف) désactive les prochains messages automatiques.
Si le cabinet fonctionne sur un ordinateur hors ligne, la réponse est signalée pour traitement manuel : la copie cloud
ne modifie jamais les données dont l’ordinateur du cabinet est responsable.

Pour un cabinet hébergé dans le cloud, la réception peut répondre directement dans cette fiche pendant les 24 heures
qui suivent le message du patient. L’écran indique l’heure limite imposée par Meta. Une réponse acceptée ferme la tâche ;
en cas d’échec, la tâche reste ouverte afin de pouvoir réessayer. Après 24 heures, un nouveau contact WhatsApp exige un
modèle approuvé. Pour un cabinet hébergé sur son ordinateur, utilisez **Ouvrir WhatsApp**, puis marquez la tâche traitée.

## Personnaliser les modèles

Dans **Paramètres > Relances**, modifiez les modèles français, anglais et arabe, les conseils après soin et l’adresse de demande d’avis. Vérifiez les variables affichées avant d’enregistrer.

# Rapports et exports

## Rapport d’activité

Ouvrez **Rapports**, puis choisissez le jour ou le mois. Le rapport distingue notamment :

- production selon la date des soins ;
- réponses aux rappels WhatsApp : rappels envoyés, taux de réponse, de confirmation et d’annulation, et demandes de changement ;
- ventes facturées selon la date des documents ;
- encaissements bruts ;
- encaissements nets après remboursements ;
- actes non facturés ;
- factures, avoirs et paiements ;
- ventilation par acte, praticien et jour.

Les devises différentes sont affichées séparément et ne sont jamais additionnées ensemble.

## Exporter

Avec l’autorisation d’export, téléchargez :

- CSV compatible avec Excel en français ;
- Excel XLSX avec feuilles structurées.

Les exports sont journalisés. Les cellules provenant du texte utilisateur sont protégées contre l’exécution de formules.

## Suivre les créances

Ouvrez **Rapports > Ancienneté des créances** et choisissez une date. Les soldes sont répartis selon l’âge depuis l’échéance : 0 à 30 jours, 31 à 60 jours, 61 à 90 jours et plus de 90 jours. Vous pouvez exporter la liste ou ouvrir le dossier patient.

## Analyser l’acquisition

Ouvrez **Rapports > Acquisition** pour comparer les sources de nouveaux patients, leur part traitée, la production associée, le parcours des demandes de réservation et les recommandations de patients. Les montants ne sont visibles qu’avec l’autorisation financière.

# Page publique et réservation en ligne

## Publier la page du cabinet

Dans **Paramètres > Page publique** :

1. choisissez une adresse courte disponible ;
2. ajoutez la présentation en français, anglais et arabe ;
3. ajoutez le numéro WhatsApp, la carte, les réseaux sociaux et le lien d’avis ;
4. associez un lien de réservation actif ;
5. choisissez les actes à mettre en avant et décidez si leurs prix sont visibles ;
6. publiez la page.

L’adresse, le téléphone et les horaires affichés proviennent de l’identité du cabinet et des horaires configurés dans l’agenda. Corrigez ces informations dans leurs écrans respectifs avant de publier.

La page publique ne montre aucune donnée patient ni liste interne du personnel. Prévisualisez-la avant de partager son adresse.

## Imprimer l’affiche avec code QR

Utilisez **Imprimer l’affiche** pour produire une affiche contenant le code QR de la page publique ou de réservation. Imprimez-la avec le navigateur. Vérifiez que l’adresse est accessible depuis le téléphone du patient, notamment hors du réseau du cabinet.

## Parcours du patient sans compte

Le patient ouvre le lien, choisit un type de rendez-vous et un créneau réel, puis renseigne ses coordonnées. Il reçoit une référence secrète pour consulter l’état de sa demande. Le cabinet doit ensuite approuver ou refuser cette demande.

La page publique, la réservation et le portail ne sont accessibles depuis Internet que si le serveur du cabinet a été exposé de manière sécurisée avec un domaine et HTTPS.

# Portail patient

## Créer l’accès d’un patient

Dans le dossier patient, le personnel autorisé :

1. vérifie l’identité de la personne en présence ;
2. lie son adresse courriel à la fiche exacte ;
3. crée un lien d’activation valable sept jours ;
4. transmet ce lien par un canal sûr.

Le patient choisit son mot de passe sur la page d’activation. Son compte est distinct des comptes du personnel.

## Fonctions disponibles pour le patient

Après connexion, le patient peut :

- consulter ses prochains rendez-vous ;
- voir ses devis acceptés et le détail de leur financement ;
- consulter ses factures, soldes et paiements ;
- suivre le montant réglé, le reste dû, les retards et les promesses enregistrées pour chaque échéance ;
- ouvrir et imprimer son accord de financement signé ;
- compléter le questionnaire médical de chaque cabinet lié ;
- accepter ou refuser une demande de partage ;
- voir les autorisations de partage actives ;
- révoquer une autorisation active.

Le registre **Financement des soins** est calculé à partir des échéances et des reçus réellement enregistrés. Il distingue
une échéance à venir, due aujourd’hui, en retard ou réglée et montre une promesse sans la présenter comme un paiement.
L’accord signé est la copie immuable du texte et du calendrier acceptés ; son empreinte de preuve reste visible à
l’impression.

Le portail n’accepte pas encore de paiement en ligne et n’affiche aucun bouton qui laisserait croire le contraire.
Pour payer, le patient contacte le cabinet. Seul le reçu enregistré par le cabinet prouve l’encaissement. Le portail
n’affiche pas non plus l’ensemble du dossier clinique.

## Parcours de soins

Dans le dossier patient, onglet **Parcours patient**, le praticien partage avec le patient des étapes de son traitement, des photos ou des paires avant/après, chacune avec une explication simple. L’avancement du plan de traitement accepté s’affiche automatiquement.

Rien n’apparaît dans l’espace du patient tant qu’il n’a pas lui-même choisi **Afficher mon parcours** ; il peut le masquer à tout moment. L’onglet indique s’il l’a activé. Un élément partagé par erreur se **retire** (avec une raison) : il disparaît de l’espace patient mais reste tracé dans le dossier.

## Consentement au partage entre cabinets

Le cabinet demande un accès en précisant le but, les catégories de données, la période et l’inclusion éventuelle des futures mises à jour. Seul le patient peut approuver ou refuser. Il peut ensuite révoquer l’accès. Chaque consultation partagée est contrôlée et journalisée ; le personnel ne dispose pas d’un contournement d’urgence du consentement.

## Récupérer un accès patient

Après vérification de l’identité, le cabinet peut créer un lien de récupération unique valable 24 heures. Le nouveau mot de passe ferme les anciennes sessions. N’envoyez jamais ce lien avant d’avoir vérifié la personne.

# Paramètres du cabinet

## Identité et documents

Dans **Paramètres > Identité du cabinet**, configurez :

- raison sociale et nom du cabinet ;
- NIF, NIS, registre de commerce et article d’imposition ;
- adresse, téléphone et courriel ;
- logo ;
- devise et affichage selon les options disponibles.

Lorsqu’une facture ou un reçu est émis, l’identité utilisée est figée dans le document. Une modification ultérieure n’altère pas les anciens documents.

## Agenda

Dans **Paramètres > Agenda**, gérez :

- fauteuils ou salles de consultation, selon les spécialités du cabinet ;
- types de rendez-vous et noms dans les trois langues ;
- durée par défaut ;
- disponibilité à la réservation en ligne ;
- horaires hebdomadaires par praticien ;
- absences individuelles ou fermeture du cabinet.

Vous pouvez définir jusqu’à deux plages par jour. Les plages ne doivent pas se chevaucher.

## Équipe

Dans **Paramètres > Équipe** :

- invitez un membre avec son rôle initial ;
- identifiez les praticiens qui apparaissent dans l’agenda ;
- ajoutez ou retirez plusieurs rôles ; leurs autorisations se cumulent sans sélecteur de rôle actif ;
- désactivez un accès ;
- créez un lien de réinitialisation de mot de passe pour un collègue admissible.

Une invitation est à usage unique et expire après sept jours. Le propriétaire et la personne connectée sont protégés contre certaines actions qui pourraient verrouiller le cabinet.

## Rôles

Dans **Paramètres > Rôles**, créez un rôle personnalisé ou modifiez ses autorisations. Accordez uniquement les fonctions nécessaires. Le rôle propriétaire est protégé.

## Questionnaire médical

Créez une version complète du questionnaire, vérifiez les formulations puis faites-la approuver par une personne autorisée. Une version approuvée reste liée aux réponses historiques et ne se modifie pas. Pour changer les questions, créez une nouvelle version.

## Relances et page publique

Les écrans correspondants permettent de personnaliser les modèles de messages, les conseils après soins, le lien d’avis, la présentation publique, les horaires et l’adresse partagée.

## Sites

Avec le module « Multi-sites », **Paramètres > Sites** permet d’ajouter les autres sites du cabinet (nom, adresse, wilaya, téléphone), de les modifier ou de les fermer. Les patients, le catalogue, l’équipe et les factures sont communs ; chaque site a ses fauteuils, ses horaires, son agenda et sa propre caisse. Choisissez le site où vous travaillez dans le menu, sous le nom du cabinet : l’agenda, l’accueil et la caisse affichent alors ce site, et le rapport d’activité ajoute un tableau par site.

## Journal d’activité

**Paramètres > Journal d’activité** montre qui a fait quoi et quand : création de patient, facture émise, paiement, prix modifié, etc., avec le nom de la personne. Filtrez par dates, personne ou domaine ; le bouton **Historique** du dossier patient ouvre le journal de ce seul patient. L’onglet « Toutes les modifications » liste chaque changement enregistré dans la base (personne et champs modifiés, jamais leur contenu). Rien dans ce journal ne peut être modifié ni supprimé. Réservé au propriétaire et à l’administrateur technique ; les honoraires n’y apparaissent que pour le propriétaire.

# Annuaire des professionnels

**Annuaire** (menu de gauche) réunit les professionnels qui aident le cabinet au quotidien : soins infirmiers, pharmacies, médecins résidents, aides-soignants, fournisseurs, laboratoires, ambulances, techniciens biomédicaux et autres métiers. Chaque fiche est vérifiée par l’équipe Cuspide avant d’apparaître. L’annuaire est gratuit pour le cabinet ; ce sont les professionnels qui paient un abonnement mensuel pour y figurer.

## Trouver un professionnel

1. L’annuaire s’ouvre sur la wilaya du site où vous travaillez. Si elle n’est pas encore renseignée, le propriétaire la choisit dans **Paramètres > Sites > Modifier > Wilaya** (les 69 wilayas).
2. Pour chercher ailleurs, choisissez une autre wilaya ou **Toute l’Algérie**, puis **Afficher**.
3. Les onglets filtrent par métier ; le chiffre indique le nombre de fiches visibles.
4. Sur chaque fiche : **Appeler**, **WhatsApp** (si le professionnel l’a donné) et **E-mail**. Vous le contactez directement ; Cuspide n’intervient pas dans votre relation.

Les fiches sont classées par ordre alphabétique : un professionnel ne peut pas payer pour apparaître en premier. Les professionnels ne voient aucune donnée de votre cabinet ni de vos patients. Quand une wilaya n’a encore aucune fiche, l’écran propose les wilayas qui en ont.

## Proposer un professionnel

Le propriétaire et la réception peuvent proposer un professionnel avec qui le cabinet travaille :

1. Cliquez sur **Proposer un professionnel**.
2. Choisissez le métier, puis saisissez le nom, la wilaya, la commune, le téléphone et, si vous les avez, le WhatsApp, l’e-mail et une phrase sur les services.
3. Cliquez sur **Envoyer la proposition**.

Proposez seulement quelqu’un qui accepte d’être contacté par Cuspide. La proposition n’apparaît pas tout de suite : l’équipe Cuspide contacte le professionnel, vérifie son activité et convient avec lui de son abonnement. La section **Vos propositions** indique où en est chaque proposition : en attente de vérification, vérifié mais pas encore publié, visible dans l’annuaire, suspendu ou retiré. Un même numéro ne peut être proposé qu’une fois par métier, et un cabinet peut avoir au plus 20 propositions en attente.

L’annuaire est servi par la version en ligne de Cuspide ; il n’apparaît pas sur l’ordinateur du cabinet.

# Super administration de la plateforme

Cette partie concerne uniquement le propriétaire de la plateforme qui vend et administre les instances. Le rôle d’opérateur est séparé des rôles du cabinet : il permet de gérer l’offre commerciale, mais ne donne jamais accès aux patients, dossiers cliniques, factures ou paiements d’un cabinet.

## Créer un cabinet client

1. Ouvrez **Super administration** depuis le menu du compte opérateur.
2. Cliquez sur **Créer un cabinet**.
3. Saisissez le nom du cabinet, le type, la langue initiale, le nom et l’adresse courriel du propriétaire.
4. Indiquez si le propriétaire est praticien.
5. Choisissez une période d’essai ou, pour un cabinet payant, les dates exactes de début et de fin.
6. Cochez uniquement les modules achetés ou inclus dans l’essai.
7. Créez le cabinet, puis copiez le lien d’activation unique.
8. Envoyez le lien au propriétaire par un canal sûr. Il expire après sept jours et lui permet de choisir lui-même son mot de passe.

L’opérateur ne choisit pas et ne connaît jamais le mot de passe du client. Si l’adresse courriel appartient déjà à un compte, utilisez le parcours prévu pour ce compte au lieu de créer un doublon.

## Réinitialiser le mot de passe d’un propriétaire

Sur la carte du cabinet, choisissez **Mot de passe du propriétaire**. La console crée un lien à usage unique valable 24 heures que le propriétaire utilise pour choisir lui-même son nouveau mot de passe. La création d’un nouveau lien révoque les anciens ; la réinitialisation ferme toutes les sessions du propriétaire. Cochez **Réinitialiser aussi la double authentification** uniquement après avoir vérifié son identité et confirmé qu’il a perdu son téléphone ou ses codes de récupération. Transmettez le lien par un canal sûr : l’opérateur ne voit et ne définit jamais le mot de passe.

## Créer le catalogue des forfaits et des prix

La section **Catalogue des forfaits** est la source commerciale des offres vendues. Pour créer un forfait :

1. cliquez sur **Nouveau forfait** et choisissez un code interne stable, par exemple `essentiel` ou `clinique_pro` ;
2. saisissez son nom en français, anglais et arabe ;
3. indiquez le prix dans la devise choisie et la durée de facturation en mois ;
4. cochez les modules inclus ; le socle **Core** reste toujours inclus ;
5. saisissez, si nécessaire, les plafonds de patients, membres actifs, sites actifs et liens de réservation actifs ; un champ vide signifie **illimité** ;
6. ajoutez le motif commercial, puis enregistrez.

Un prix ou un contenu déjà publié ne se réécrit pas : **Nouvelle version** crée une version immuable. Les cabinets déjà affectés gardent exactement leur version, leurs modules et leurs limites jusqu’à une nouvelle affectation. **Archiver** retire le forfait des nouvelles affectations sans supprimer son historique ; une réactivation exige également un motif.

### Affecter un forfait et des limites à un cabinet

Sur la carte du cabinet, choisissez **Affecter un forfait**, sélectionnez sa version actuelle et contrôlez les limites. Vous pouvez conserver les limites proposées ou les adapter pour ce contrat précis. L’affectation remplace ensemble les modules vendus et les plafonds, puis conserve le forfait, la version, les valeurs exactes, le motif, l’opérateur et l’heure dans un historique non modifiable.

La carte compare l’utilisation réelle au plafond : patients, membres actifs, sites actifs et liens de réservation actifs. Une fois un plafond atteint, toutes les voies d’écriture concernées — formulaire, import, activation ou API interne — refusent l’élément supplémentaire. Les données existantes restent consultables et rien n’est supprimé. Augmentez la limite ou affectez une autre version pour autoriser une nouvelle création. Chaque limite appartient uniquement au cabinet affecté.

## Modifier les fonctions vendues

Sur la carte du cabinet, cliquez sur **Gérer les modules**, modifiez la sélection puis enregistrez. Les menus correspondants et les actions serveur sont activés ou retirés ensemble ; masquer seulement un bouton ne suffit pas à contrôler l’accès.

Utilisez cette modification directe pour une exception commerciale ponctuelle. Pour une offre standard avec un prix et des plafonds reproductibles, affectez plutôt un forfait : ses modules et ses limites sont appliqués ensemble et restent rattachés à une version identifiable.

Avant de retirer un module, convenez avec le client du traitement des tâches en cours et des exports nécessaires. Les données historiques ne doivent pas être supprimées pour transformer une offre commerciale.

## Gérer les demandes et périodes d’essai

La page publique **Demander un essai** recueille le cabinet, le contact, le téléphone, l’adresse courriel et les renseignements commerciaux utiles. Dans **Super administration > Demandes d’essai** :

1. ouvrez la demande et contactez la personne par téléphone, WhatsApp ou courriel ;
2. marquez-la contactée ou refusée, ou choisissez de créer le cabinet d’essai ;
3. vérifiez les données préremplies, la durée et les modules inclus ;
4. créez le cabinet puis transmettez le lien d’activation au propriétaire.

La carte d’un cabinet indique son offre, la fin de l’essai et des compteurs d’utilisation sans contenu patient. L’opérateur peut prolonger ou démarrer un essai. Le passage en offre payante se fait désormais en enregistrant une période payée datée, et non en créant un abonnement sans fin.

### Accepter automatiquement les nouveaux essais

Le bouton **Accepter automatiquement les nouveaux essais**, en haut de la Super administration, est désactivé par défaut.

- **Activé** : après les contrôles anti-abus, chaque nouvelle demande valide crée immédiatement un cabinet d’essai de 30 jours avec les modules d’essai sans coût externe. La page de confirmation remet au demandeur un lien personnel valable sept jours pour choisir son mot de passe.
- **Désactivé** : la demande reste dans **Demandes d’essai** jusqu’à votre traitement manuel habituel.
- **En cas d’échec** : aucun cabinet incomplet n’est conservé ; la demande reste dans la boîte pour être traitée manuellement.

Chaque changement du bouton est attribué à l’opérateur dans un historique non modifiable. Le formulaire conserve sa validation, son champ piège et sa limitation par adresse IP. Les rappels WhatsApp et le module Laboratoire ne sont pas accordés automatiquement : ils nécessitent toujours une décision commerciale explicite. Si l’opérateur qui a autorisé l’automatisation perd son accès à la plateforme, les créations automatiques s’arrêtent.

À l’expiration, le personnel conserve la consultation, les rapports et les exports, mais les modifications sont bloquées. La réservation publique et les rappels WhatsApp automatiques s’arrêtent également. Les données ne sont jamais supprimées à la fin de l’essai ; une prolongation ou le passage en offre payante rétablit les actions autorisées.

### Source des demandes et recommandations entre cabinets

La page **Demander un essai** demande aussi « Comment nous avez-vous connu ? ». La réponse apparaît sur la demande dans la console, avec la mention **Recommandé par …** lorsque le visiteur est arrivé par le lien d’un cabinet client.

Côté cabinet, le propriétaire trouve son lien personnel dans **Paramètres > Recommander le logiciel** : il peut le copier ou le partager sur WhatsApp et voit le nombre de demandes reçues, de cabinets créés et de jours offerts, sans le nom des cabinets recommandés.

Quand un cabinet recommandé a été créé, sa carte dans la console affiche **Offrir 30 jours à …**. Un clic récompense le cabinet qui l’a recommandé, une seule fois : les jours s’ajoutent à son essai (un essai terminé repart d’aujourd’hui) ou, s’il paie déjà, sont notés comme crédit à déduire de son prochain renouvellement. Chaque récompense figure dans le journal d’activité du cabinet récompensé.

### Demander plus de temps

Pendant l’essai, et aussi une fois l’essai terminé, le propriétaire voit **Demander plus de temps** dans le bandeau d’essai. Il peut ajouter un court message (sans aucune information sur un patient) puis envoyer la demande ; le bandeau affiche alors **Demande envoyée · en attente**. Une seule demande peut être en attente à la fois. Sur l’ordinateur du cabinet, le bandeau propose seulement les contacts de l’équipe.

La demande apparaît dans la console, section **Demandes de prolongation**, avec la fin d’essai actuelle et le message ; l’opérateur reçoit aussi un courriel si l’envoi est configuré. **Accorder 14 jours** prolonge l’essai immédiatement (un essai terminé repart d’aujourd’hui) ; **Refuser** laisse la date inchangée. Pour une autre durée, utilisez la prolongation de la carte du cabinet. La décision reste affichée deux semaines dans le bandeau du cabinet, puis le propriétaire peut faire une nouvelle demande.

### Entonnoir de conversion

La console affiche aussi un **Entonnoir de conversion** sur les 12 derniers mois : demandes d’essai reçues, cabinets créés à partir de ces demandes, cabinets **actifs** (le personnel a travaillé dans le logiciel au moins 3 jours différents ; les simples connexions ne comptent pas) et cabinets **payants** (qui ne sont plus en essai). Chaque demande est comptée dans le mois où elle est arrivée, avec le taux de passage d’une étape à l’autre.

Le tableau **Par source** reprend la réponse « Comment nous avez-vous connu ? ». La ligne **Sans demande (créé directement)** compte les cabinets créés sans demande d’essai ; vos propres cabinets n’y figurent pas. L’entonnoir ne montre que des nombres, jamais le contenu d’un cabinet.

## Contrôler les abonnements payants

Chaque cabinet payant affiche une ligne commerciale distincte : état de l’accès, début de période, date **Payé jusqu’au**, nombre de jours avant renouvellement et nombre d’événements conservés. Les anciens cabinets payants sans date sont clairement signalés **Dates à régulariser** ; utilisez **Corriger les dates** avec un motif.

### Enregistrer un règlement

1. Sur la carte du cabinet, choisissez **Enregistrer un règlement**.
2. Saisissez le montant reçu en unités monétaires, la devise et le moyen : CCP, BaridiMob, virement bancaire, espèces ou autre.
3. Indiquez la date de réception, le début de la période et la date inclusive **Payé jusqu’au**.
4. Ajoutez une référence traçable si elle existe, puis enregistrez.

Le règlement devient un reçu commercial immuable. Il convertit un essai en abonnement payant, active l’accès et applique exactement la période saisie. Une erreur ne se corrige pas en réécrivant ce reçu : utilisez **Corriger les dates** avec le motif approprié ; les anciennes et nouvelles dates restent dans l’historique.

### Échéance, suspension et révocation

- Quinze jours avant l’échéance, le cabinet voit un rappel persistant sur toutes les pages ; les trois derniers jours utilisent un niveau urgent.
- La date **Payé jusqu’au** est inclusive. Le lendemain, le cabinet passe en lecture seule : consultation, rapports et exports restent disponibles, mais les modifications, la réservation publique et les rappels automatiques s’arrêtent.
- **Suspendre** applique immédiatement le même mode lecture seule, avec un motif obligatoire. Utilisez-le pour une vérification ou un litige temporaire.
- **Révoquer** retire entièrement l’accès au cabinet sans effacer ses données. Utilisez-le seulement pour une résiliation ou une décision explicite.
- **Réactiver** enlève une suspension ou une révocation. Si la période payée est déjà terminée, le cabinet reste en lecture seule jusqu’à la correction de la période ou l’enregistrement d’un nouveau règlement.

Le bouton **Historique** montre l’opérateur, l’heure, les anciennes et nouvelles dates, les changements d’accès et les références de règlement. Ces événements ne sont ni modifiables ni supprimables. Ils ne contiennent aucune donnée patient, clinique ou facture du cabinet.

## Gérer l’annuaire des professionnels

La section **Annuaire des professionnels**, en bas de la super administration, montre les fiches proposées par les cabinets et celles que vous ajoutez vous-même. En haut : le nombre de fiches à vérifier, de fiches visibles, de fiches dont la période se termine dans les 7 jours, et le total des abonnements mensuels des fiches visibles.

1. **À vérifier** : contactez le professionnel, vérifiez son activité, puis **Vérifier**. Une fiche vérifiée n’est pas encore visible.
2. **Modifier** corrige la fiche et fixe l’abonnement mensuel. **Ajouter un professionnel** crée une fiche déjà vérifiée.
3. **Paiement** enregistre le règlement reçu (CCP, BaridiMob, virement, espèces ou autre), avec la période qu’il couvre. Le reçu ne peut plus être modifié. La fiche apparaît aux cabinets de sa wilaya tant que la période payée couvre la date du jour (heure d’Alger) et disparaît d’elle-même à son terme.
4. **Corriger la date** offre des jours ou corrige une erreur sans créer de reçu ; un motif est obligatoire. Laisser la date vide masque la fiche tout de suite.
5. **Suspendre** (motif obligatoire) masque la fiche ; **Réactiver** la remet. **Retirer** est pour un professionnel qui a cessé son activité ; rien n’est jamais supprimé.
6. **Historique** liste chaque proposition, vérification, modification, paiement et correction avec son auteur.

## Limites de la super administration

L’espace montre seulement les informations commerciales nécessaires : identité du cabinet, propriétaire, statut et modules attribués. Pour dépanner une fonction, demandez au client les messages d’erreur et les journaux techniques appropriés ; ne demandez jamais son mot de passe ni une copie non sécurisée de données patient.

# Sécurité du compte

## Activer la vérification en deux étapes

Dans **Paramètres > Sécurité** :

1. démarrez l’activation ;
2. scannez le code avec une application d’authentification ;
3. saisissez le code de vérification ;
4. conservez les huit codes de récupération dans un endroit sûr.

Chaque code de récupération ne fonctionne qu’une fois.

## Gérer les sessions

Consultez les sessions actives et révoquez celles que vous ne reconnaissez pas. Une modification de mot de passe peut fermer les autres sessions.

## Changer son mot de passe

Dans **Paramètres > Sécurité**, saisissez le mot de passe actuel, puis le nouveau mot de passe deux fois. Les autres appareils sont déconnectés.

## Mot de passe oublié

Utilisez **Mot de passe oublié** sur la page de connexion. Selon la configuration :

- le courriel de récupération est envoyé sans révéler si l’adresse existe ;
- un propriétaire ou administrateur crée un lien depuis l’équipe ;
- le propriétaire demande à la personne qui administre le serveur d’exécuter la procédure de récupération.

Les liens sont temporaires et à usage unique. Pour un téléphone perdu, l’administrateur peut aussi désactiver la vérification en deux étapes lors d’une réinitialisation autorisée.

# Utilisation sur téléphone et hors connexion

L’interface s’adapte aux téléphones, tablettes et ordinateurs. La caméra peut être utilisée pour les documents cliniques et, selon le navigateur, les codes de stock.

## Ce que signifie « sans Internet »

Dans une installation locale, un ordinateur du cabinet exécute le serveur et conserve la base de données ainsi que les documents. Les autres appareils l’ouvrent par le réseau Wi-Fi ou filaire du cabinet. Une coupure d’Internet n’arrête donc pas le travail interne tant que le serveur et le réseau local fonctionnent.

| Situation | Résultat |
| --- | --- |
| Internet est coupé, mais le serveur et le Wi-Fi fonctionnent | Agenda, réception, patients, clinique, factures, caisse, stock, rapports et impressions continuent localement |
| Le Wi-Fi est coupé ou le serveur est éteint | L’application devient inaccessible ; aucune saisie n’est enregistrée ni mise en attente |
| Internet revient avec une copie cloud jumelée | Les changements en attente se synchronisent automatiquement |
| Un patient essaie le portail depuis chez lui sans copie cloud accessible | Le portail, la réservation et la page publique ne sont pas accessibles |

L’application installée sur l’écran d’accueil reste une interface vers le serveur. Aucune donnée patient, clinique ou financière n’est stockée hors connexion sur le téléphone ou l’ordinateur, et aucune file d’écriture locale n’existe. Cette règle évite les copies divergentes et les numéros de facture concurrents.

## Installer l’accès sur un téléphone ou une tablette

1. Connectez l’appareil au Wi-Fi du cabinet.
2. Ouvrez l’adresse HTTPS du serveur, par exemple `https://192.168.1.8`.
3. Si l’installation locale utilise son propre certificat, installez d’abord le certificat du cabinet depuis `http://192.168.1.8/ca.crt`, puis accordez-lui la confiance selon le système.
4. Dans Safari ou Chrome, choisissez **Ajouter à l’écran d’accueil**.
5. Ouvrez l’icône créée et connectez-vous avec votre propre compte.

N’écrivez pas l’adresse Internet dans le Terminal et ne copiez pas la syntaxe Markdown d’un lien. L’adresse se saisit directement dans la barre d’adresse du navigateur. Utilisez l’adresse IP réelle du serveur ; elle doit être réservée dans le routeur pour ne pas changer.

## Installer le serveur sur Windows ou macOS

Le paquet hors connexion dépend du processeur :

- Windows Intel/AMD : `cabinet-offline-windows-amd64.zip` ;
- Mac Intel : `cabinet-offline-amd64.tar.gz` ;
- Mac Apple Silicon M1, M2, M3 ou M4 : `cabinet-offline-arm64.tar.gz`.

Conservez aussi le fichier `.sha256` portant le même nom pour vérifier que le paquet n’a pas été altéré. Docker Desktop doit être installé et démarré.

Après extraction :

- sur Windows, ouvrez PowerShell dans le dossier `cabinet-offline`, puis exécutez `powershell -ExecutionPolicy Bypass -File .\install.ps1` ;
- sur macOS, ouvrez le Terminal dans le dossier `cabinet-offline`, puis exécutez `./install.sh`.

Le script demande l’adresse IP du serveur, charge les images incluses et démarre la base, l’application, le proxy HTTPS et les sauvegardes. Si le port 80 est déjà utilisé, arrêtez l’autre serveur Web ou configurez un port libre avant de relancer ; ne supprimez pas un conteneur ou un service inconnu sans l’identifier.

La procédure complète, y compris le certificat, le jumelage cloud, les sauvegardes, les mises à jour et la restauration, se trouve dans le [guide d’installation du cabinet](./INSTALLATION-CABINET.md).

## Où sont conservées les données

- La base PostgreSQL du serveur contient les données structurées.
- Le stockage privé du serveur contient les images et documents cliniques.
- Les sauvegardes quotidiennes contiennent les deux ensembles et leur empreinte de contrôle.
- Les téléphones et postes clients ne conservent pas de copie de travail hors connexion.
- Avec le mode cloud jumelé, une copie synchronisée est conservée dans l’infrastructure cloud selon la configuration du déploiement.

Copiez régulièrement les sauvegardes sur un support externe chiffré et testez une restauration. Une sauvegarde laissée uniquement sur le même disque que le serveur ne protège ni contre la panne du disque, ni contre le vol.

# Parcours quotidiens recommandés

## Ouverture du cabinet

1. Vérifiez la connexion au serveur.
2. Consultez le tableau de bord et l’agenda.
3. Ouvrez la caisse avec le fond réel.
4. Vérifiez les demandes de réservation et les relances du jour.
5. Traitez les alertes urgentes de stock ou de stérilisation.

## Accueil d’un patient

1. Recherchez le patient avant de créer une fiche.
2. Vérifiez son identité et ses coordonnées.
3. Mettez à jour le questionnaire médical si nécessaire.
4. Faites avancer le statut dans la réception.
5. Signalez au praticien les alertes visibles.

## Consultation clinique

1. Ouvrez le dossier depuis l’agenda ou la réception.
2. Lisez les alertes et le questionnaire révisé.
3. Consultez le plan, l’odontogramme et les documents utiles.
4. Enregistrez les actes réellement réalisés.
5. Complétez et signez la note.
6. Confirmez les consommables en attente et le sachet stérile si nécessaire.
7. Préparez le message après soins.

## Sortie et encaissement

1. Vérifiez les actes réalisés.
2. Créez puis contrôlez la facture.
3. Émettez-la seulement lorsqu’elle est correcte.
4. Enregistrez le paiement ou l’acompte.
5. Remettez le reçu et, si nécessaire, le prochain rendez-vous.
6. Vérifiez les échéances ou le solde restant.

## Fermeture du cabinet

1. Vérifiez les patients encore dans la file.
2. Contrôlez les actes non facturés et les consommations en attente.
3. Comptez puis clôturez la caisse.
4. Vérifiez que la sauvegarde quotidienne est planifiée et que l’espace disque est suffisant.

# Fonctions prévues mais non disponibles

Les fonctions suivantes appartiennent à la feuille de route et ne doivent pas être promises comme disponibles :

| Domaine | Non disponible actuellement |
| --- | --- |
| Accès et portail | Accès Internet au serveur local sans configuration sécurisée, paiement en ligne, accès familial ou tuteur |
| Communication | Envoi automatique par SMS et campagnes marketing avec gestion du consentement ; les rappels WhatsApp automatiques existent déjà selon module |
| Clinique | Dossier parodontal graphique, dents temporaires, annotations et mesures d’images, visualiseur DICOM spécialisé ; les formulaires et consentements signés simples sont disponibles |
| Financement | Demande de financement à un organisme externe et paiement en ligne ; les devis, échéanciers et acomptes internes existent déjà |
| Opérations | Suivi complet des travaux de laboratoire, maintenance des équipements, pièces jointes et récurrence des dépenses |
| Finance avancée | Facturation familiale, facturation à un tiers et analyse détaillée de rentabilité par fauteuil, traitement ou site ; le budget mensuel et les distributions approuvées entre associés sont déjà disponibles |
| Entreprise | Entités juridiques multiples, consolidation financière inter-cabinets, API publique et intégrations FHIR ; le mode multi-sites opérationnel existe déjà selon module |
| Plateforme SaaS | Plans tarifaires, limites d’usage, paiement en ligne du client et webhooks ; les demandes d’essai, modules, créations de cabinets, périodes payées, règlements manuels, suspension, révocation et historique commercial existent déjà |

La file de salle d’attente, les compteurs de tâches, les permissions personnalisées et le choix commercial des modules sont déjà disponibles ; ils ne font plus partie de cette liste.

# Résolution des problèmes courants

## Diagnostic rapide

| Symptôme | Première vérification |
| --- | --- |
| Un compteur ne disparaît pas | Ouvrez sa liste et terminez réellement la tâche ; le compteur se rafraîchit ensuite au plus tard au prochain retour dans l’application |
| `ERR_SSL_PROTOCOL_ERROR` sur une adresse IP | Vérifiez que le proxy du cabinet est démarré et que vous utilisez l’adresse et le protocole indiqués par l’installateur |
| Le navigateur avertit que le certificat n’est pas fiable | Installez `http://<IP-du-serveur>/ca.crt`, accordez-lui la confiance, puis rouvrez l’adresse HTTPS |
| Docker indique que le port 80 est déjà utilisé | Identifiez le service qui occupe le port 80 et arrêtez-le ou changez sa configuration avant de relancer le cabinet |
| Le serveur fonctionne sur lui-même, mais pas sur les autres appareils | Vérifiez qu’ils utilisent le même réseau, la bonne IP fixe et qu’un pare-feu ne bloque pas l’accès |
| Un menu acheté reste absent | Vérifiez d’abord le module du cabinet, puis les autorisations du rôle et reconnectez le compte |

## Une fonction ou un bouton est absent

Vérifiez le module commercial du cabinet, le rôle du compte dans **Paramètres > Équipe** et les autorisations dans **Paramètres > Rôles**. Une fonction peut aussi être cachée parce que le patient est archivé, qu’un document est déjà émis ou qu’une étape précédente n’est pas terminée.

## Une action est refusée

Lisez le message affiché. Les causes habituelles sont : conflit de rendez-vous, document immuable, caisse déjà clôturée, lot insuffisant ou expiré, demande de réservation déjà traitée, absence d’autorisation, ou fiche modifiée par une autre personne.

## Le logiciel indique qu’il est hors connexion

N’enregistrez pas de nouvelles données. Vérifiez le Wi-Fi ou le câble réseau, puis confirmez que le serveur du cabinet est allumé. Rechargez la page seulement après le retour de la connexion.

## Un document imprimé n’a pas la bonne langue

Revenez à l’écran d’impression et choisissez explicitement **Français**, **Arabe** ou **Bilingue**. Vérifiez aussi la langue préférée du patient.

## Un patient semble exister en double

Recherchez avec le numéro de téléphone, les variantes du nom et les patients archivés. Ne créez pas une nouvelle fiche avant vérification. La fusion de deux fiches n’est pas encore disponible dans l’interface.

## Un montant paraît incorrect

Ouvrez le compte patient et vérifiez séparément les factures, avoirs, paiements, remboursements et crédits non affectés. N’ajoutez pas une écriture compensatrice sans identifier l’origine. Demandez à une personne autorisée de corriger le document selon le parcours prévu.

## Une sauvegarde ou une restauration est nécessaire

La personne qui administre le serveur doit suivre [le guide d’installation du cabinet](./INSTALLATION-CABINET.md). Une restauration remplace les données actives et doit être préparée avec une sauvegarde de sécurité.
