# KoraCapital — Spécification de Sécurité Firestore (Phase 0)

## 1. Invariants de Données
1. **Isolation PII & Portefeuille (`users/{userId}`)** : Un utilisateur authentifié (`email_verified == true`) ne peut lire, créer ou modifier que son propre document `users/{uid}`. Les champs d'identité (`uid`, `email`, `referralCode`, `createdAt`) sont immuables après création.
2. **Intégrité des Contrats (`investments/{investmentId}`)** : Tout contrat appartient à `request.auth.uid`, démarre à `daysCredited == 0` et `status == 'active'`, et respecte exactement les 6 paliers autorisés (3 500 à 50 000 FCFA, durées 45 à 90 jours). Un contrat passé à `status == 'completed'` est verrouillé (terminal state locking).
3. **Immutabilité du Grand Livre (`transactions/{transactionId}`)** : Toute transaction est append-only (`allow update, delete: if false`). Les retraits exigent `amountGross >= 2000` et `feeAmount == amountGross * 0.15` (ou arrondi entier exact).
4. **Isolation des Bonus Parrainage (`referrals/{referralRecordId}`)** : Un filleul ne peut jamais modifier le document `users/{sponsorUid}` de son parrain. Il enregistre une commission (`claimed == false`, `ratePercent in [10, 5, 2]`, `bonusAmount <= 5000`), et seul le parrain (`sponsorUid == request.auth.uid`) peut marquer `claimed == true` en créditant son propre solde.
5. **Annuaire Sans PII (`referralDirectory/{referralCode}`)** : Lecture unitaire (`get`) autorisée aux utilisateurs connectés pour résoudre la chaîne N1/N2/N3, listing interdit (`allow list: if false`), et entrée immuable après création.

## 2. Les 12 Payloads Malveillants ("Dirty Dozen")
1. **Usurpation d'identité à la création** : `users/victim_uid` avec `{ uid: "victim_uid", ... }` par `attacker_uid` → Rejeté par `isOwner(userId)` et `incoming().uid == request.auth.uid`.
2. **Auto-attribution de solde initial** : `users/attacker_uid` à la création avec `{ balance: 9999999 }` → Rejeté par `incoming().balance == 0`.
3. **Champ fantôme (Shadow Field)** : `users/attacker_uid` avec `{ ..., isAdmin: true }` → Rejeté par `keys().hasOnly([...])`.
4. **Email non vérifié** : Écriture avec `request.auth.token.email_verified == false` → Rejeté par `isVerifiedUser()`.
5. **ID empoisonné (1,5 Ko)** : Document ID de 1500 caractères → Rejeté par `isValidId()` (`size() <= 128`).
6. **Scrapping massif (`list` sur `users` ou `referralDirectory`)** : Requête `collection('users')` sans filtre ou `collection('referralDirectory')` → Rejeté (`allow list` exige `resource.data.uid == request.auth.uid` sur `users` et `false` sur `referralDirectory`).
7. **Retrait inférieur au minimum (2 000 FCFA) ou sans frais de 15 %** : `transactions` de type `withdrawal` avec `amountGross: 500` ou `feeAmount: 0` → Rejeté par `isValidTransaction()`.
8. **Modification d'un contrat terminé** : Mise à jour d'un document `investments/{id}` où `existing().status == 'completed'` → Rejeté par Terminal State Locking.
9. **Double réclamation d'un bonus parrainage** : Mise à jour sur `referrals/{id}` alors que `existing().claimed == true` → Rejeté par `existing().claimed == false && incoming().claimed == true`.
10. **Bonus parrainage gonflé** : Création sur `referrals/{id}` avec `bonusAmount: 1000000` → Rejeté par `bonusAmount <= 5000 && ratePercent in [2, 5, 10]`.
11. **Modification du grand livre (`transactions`)** : `updateDoc` ou `deleteDoc` sur `transactions/{id}` → Rejeté (`allow update, delete: if false`).
12. **Horodatage falsifié** : `createdAt` ou `updatedAt` client différent de `request.time` → Rejeté par `incoming().createdAt == request.time` / `updatedAt == request.time`.
