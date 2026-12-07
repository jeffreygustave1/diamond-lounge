rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    function isGuest() { return request.auth != null && request.auth.token.firebase.sign_in_provider == 'anonymous'; }
    function isMemberAccount() { return request.auth != null && !isGuest(); }
    function isDiamondLoungeOwner() {
      return request.auth != null
        && request.auth.uid == 'NlOxj6tdInP9SMKcYIUtz1MeZ2z2'
        && request.auth.token.email == 'jeffreygustave1@gmail.com'
        && request.auth.token.email_verified == true
        && request.auth.token.firebase.sign_in_provider == 'google.com';
    }
    function hasCustomizationCollectionEntitlement() {
      let entitlementPath = /databases/$(database)/documents/premiumEntitlements/$(request.auth.uid);
      return request.auth != null
        && exists(entitlementPath)
        && get(entitlementPath).data.customizationCollection == true;
    }
    function hasPremiumCategoryEntitlement(field) {
      let entitlementPath = /databases/$(database)/documents/premiumEntitlements/$(request.auth.uid);
      return request.auth != null && exists(entitlementPath)
        && get(entitlementPath).data.get(field, false) == true;
    }
    function mayUseCustomizationCollection() {
      return isDiamondLoungeOwner() || hasCustomizationCollectionEntitlement();
    }
    function mayUseCosmeticCategory(category) {
      return isDiamondLoungeOwner() || hasCustomizationCollectionEntitlement()
        || (category == 'aura' && hasPremiumCategoryEntitlement('profileAuras'))
        || (category == 'frame' && hasPremiumCategoryEntitlement('avatarFrames'))
        || (category == 'nameplate' && hasPremiumCategoryEntitlement('nameplateStyles'))
        || (category == 'badges' && hasPremiumCategoryEntitlement('profileBadges'))
        || (category == 'backdrop' && hasPremiumCategoryEntitlement('profileBackdrops'));
    }
    function mayDisplayCosmetics(c) {
      return isValidProfileCosmetics(c)
        && (c.aura == 'none' || mayUseCosmeticCategory('aura'))
        && (c.frame == 'none' || mayUseCosmeticCategory('frame'))
        && (c.nameplate == 'classic' || mayUseCosmeticCategory('nameplate'))
        && (c.backdrop == 'midnight' || mayUseCosmeticCategory('backdrop'))
        && (c.get('voiceTheme', 'classic') == 'classic' || mayUseCosmeticCategory('backdrop'))
        && (c.badges.size() == 0 || mayUseCosmeticCategory('badges'));
    }
    function isDefaultProfileCosmetics(c) {
      return c is map
        && c.aura == 'none'
        && c.frame == 'none'
        && c.nameplate == 'classic'
        && c.backdrop == 'midnight'
        && c.get('voiceTheme', 'classic') == 'classic'
        && c.badges is list
        && c.badges.size() == 0;
    }

    function isValidProfileCosmetics(c) {
      return c is map
        && c.keys().hasAll(['aura', 'frame', 'nameplate', 'badges', 'backdrop'])
        && c.keys().hasOnly(['aura', 'frame', 'nameplate', 'badges', 'backdrop', 'voiceTheme'])
        && c.aura in ['none', 'moonlight', 'starlight', 'aurora', 'nebula', 'ember', 'frost', 'rose']
        && c.frame in ['none', 'silver', 'gold', 'diamond', 'aurora', 'obsidian', 'rose', 'celestial', 'sapphire']
        && c.nameplate in ['classic', 'champagne', 'silverline', 'aurora', 'sapphire', 'rosegold', 'obsidian', 'emerald', 'violet']
        && c.backdrop in ['midnight', 'aurora', 'sapphire', 'rose', 'emerald', 'sunset', 'violet', 'champagne', 'spectrum']
        && (!('voiceTheme' in c) || c.voiceTheme in ['classic', 'crystal-blue'])
        && c.badges is list
        && c.badges.size() <= 3
        && c.badges.hasOnly(['comet', 'starlight', 'music', 'gamer', 'creator', 'artist', 'explorer', 'builder', 'bookworm', 'bloom', 'frost', 'flame', 'crown', 'moon', 'crystal']);
    }

    match /users/{userId} {
      function hasSilverGifEntitlement() {
        let entitlementPath = /databases/$(database)/documents/premiumEntitlements/$(request.auth.uid);
        return exists(entitlementPath)
          && get(entitlementPath).data.silverGifPack == true;
      }

      function maySaveGifPicture() {
        return !('picture' in request.resource.data)
          || !(request.resource.data.picture is string
            && request.resource.data.picture.matches('^data:image/gif;base64,.*'))
          || isDiamondLoungeOwner()
          || hasSilverGifEntitlement();
      }
      function maySaveCosmetics() {
        // A member may retain previously saved cosmetics from categories they do not own.
        // Entitlement is required only when that specific category is changed.
        let oldCosmetics = resource.data.get('cosmetics', {});
        let newCosmetics = request.resource.data.get('cosmetics', {});
        return !request.resource.data.diff(resource.data).affectedKeys().hasAny(['cosmetics'])
          || mayUseCustomizationCollection()
          || (
            newCosmetics is map
            && (
              newCosmetics.aura == oldCosmetics.get('aura', 'none')
              || newCosmetics.aura == 'none'
              || mayUseCosmeticCategory('aura')
            )
            && (
              newCosmetics.frame == oldCosmetics.get('frame', 'none')
              || newCosmetics.frame == 'none'
              || mayUseCosmeticCategory('frame')
            )
            && (
              newCosmetics.nameplate == oldCosmetics.get('nameplate', 'classic')
              || newCosmetics.nameplate == 'classic'
              || mayUseCosmeticCategory('nameplate')
            )
            && (
              newCosmetics.backdrop == oldCosmetics.get('backdrop', 'midnight')
              || newCosmetics.backdrop == 'midnight'
              || mayUseCosmeticCategory('backdrop')
            )
            && (
              newCosmetics.get('voiceTheme', 'classic') == oldCosmetics.get('voiceTheme', 'classic')
              || newCosmetics.get('voiceTheme', 'classic') == 'classic'
              || mayUseCosmeticCategory('backdrop')
            )
            && (
              newCosmetics.badges == oldCosmetics.get('badges', [])
              || newCosmetics.badges.size() == 0
              || mayUseCosmeticCategory('badges')
            )
          );
      }

      allow read: if request.auth != null;

      allow create: if isMemberAccount()
        && request.auth.uid == userId
        && request.resource.data.keys().hasAll(['uid', 'displayName', 'createdAt'])
        && request.resource.data.keys().hasOnly([
          'uid', 'displayName', 'createdAt', 'lastSeenAt', 'lastWelcomeAt'
        ])
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.displayName is string
        && request.resource.data.displayName.size() > 0
        && request.resource.data.displayName.size() <= 30
        && request.resource.data.createdAt == request.time
        && (!('lastSeenAt' in request.resource.data) || request.resource.data.lastSeenAt == request.time)
        && (!('lastWelcomeAt' in request.resource.data) || request.resource.data.lastWelcomeAt == request.time);

      allow update: if request.auth != null
        && request.auth.uid == userId
        && request.resource.data.uid == userId
        && request.resource.data.displayName == resource.data.displayName
        && request.resource.data.displayName is string
        && request.resource.data.displayName.size() >= 2
        && request.resource.data.displayName.size() <= 30
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly([
          'displayName', 'avatar', 'picture', 'badges', 'cosmetics', 'updatedAt',
          'lastSeenAt', 'lastWelcomeAt'
        ])
        && (!request.resource.data.diff(resource.data).affectedKeys().hasAny(['lastSeenAt'])
          || request.resource.data.lastSeenAt == request.time)
        && (!request.resource.data.diff(resource.data).affectedKeys().hasAny(['lastWelcomeAt'])
          || request.resource.data.lastWelcomeAt == request.time)
        && (!('avatar' in request.resource.data) || request.resource.data.avatar is string)
        && (!('picture' in request.resource.data) || (request.resource.data.picture is string && request.resource.data.picture.size() <= 600000))
        && maySaveGifPicture()
        && maySaveCosmetics()
        && (!('cosmetics' in request.resource.data) || isValidProfileCosmetics(request.resource.data.cosmetics))
        && (!('badges' in request.resource.data)
          || (request.resource.data.badges is list && request.resource.data.badges.size() <= 4))
        && (!('updatedAt' in request.resource.data) || request.resource.data.updatedAt == request.time);
      allow delete: if false;
    }

    match /users/{userId}/watchFavorites/{videoId} {
      allow read: if request.auth != null && request.auth.uid == userId;
      allow create, update: if request.auth != null
        && request.auth.uid == userId
        && request.resource.data.keys().hasOnly(['uid','videoId','title','thumbnail','savedAt'])
        && request.resource.data.uid == userId
        && request.resource.data.videoId == videoId
        && videoId.matches('^[A-Za-z0-9_-]{11}$')
        && request.resource.data.title is string
        && request.resource.data.title.size() > 0
        && request.resource.data.title.size() <= 160
        && request.resource.data.thumbnail is string
        && request.resource.data.thumbnail.size() <= 500
        && request.resource.data.savedAt == request.time;
      allow delete: if request.auth != null && request.auth.uid == userId;
    }

    match /messages/{messageId} {
      allow read: if request.auth != null;

      allow create: if isMemberAccount()
        && request.resource.data.keys().hasAll([
          'uid', 'username', 'channelId', 'text', 'timestamp'
        ])
        && request.resource.data.keys().hasOnly([
          'uid', 'username', 'channelId', 'text', 'timestamp',
          'attachment', 'replyTo'
        ])
        && (!('replyTo' in request.resource.data) || (
          request.resource.data.replyTo is map
          && request.resource.data.replyTo.keys().hasOnly(['id', 'uid', 'username', 'text'])
          && request.resource.data.replyTo.id is string
          && request.resource.data.replyTo.id.size() <= 160
          && request.resource.data.replyTo.uid is string
          && request.resource.data.replyTo.uid.size() <= 128
          && request.resource.data.replyTo.username is string
          && request.resource.data.replyTo.username.size() <= 80
          && request.resource.data.replyTo.text is string
          && request.resource.data.replyTo.text.size() <= 180
        ))
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.username is string
        && request.resource.data.username.size() > 0
        && request.resource.data.username.size() <= 30
        && request.resource.data.channelId is string
        && request.resource.data.channelId.size() > 0
        && request.resource.data.channelId.size() <= 80
        && request.resource.data.text is string
        && request.resource.data.text.size() > 0
        && request.resource.data.text.size() <= 2000
        && request.resource.data.timestamp == request.time;

      allow update, delete: if false;
    }

    match /servers/{serverId} {
      // Authenticated members can browse the server directory. Private servers
      // still require owner approval before their channels become accessible.
      allow get, list: if request.auth != null;

      allow create: if request.auth != null
        && request.resource.data.keys().hasAll([
          'name',
          'nameLower',
          'visibility',
          'ownerUid',
          'memberUids',
          'createdAt'
        ])
        && request.resource.data.keys().hasOnly([
          'name',
          'nameLower',
          'visibility',
          'ownerUid',
          'memberUids',
          'createdAt'
        ])
        && request.resource.data.ownerUid == request.auth.uid
        && request.resource.data.memberUids is list
        && request.resource.data.memberUids.size() == 1
        && request.resource.data.memberUids[0] == request.auth.uid
        && request.resource.data.name is string
        && request.resource.data.name.size() >= 2
        && request.resource.data.name.size() <= 40
        && request.resource.data.nameLower is string
        && request.resource.data.visibility in ['private', 'public']
        && request.resource.data.createdAt == request.time;

      allow update: if request.auth != null && (
        (resource.data.ownerUid == request.auth.uid
          && request.resource.data.ownerUid == resource.data.ownerUid
          && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['appearanceTheme']))
        || (
          request.resource.data.diff(resource.data).affectedKeys().hasOnly(['memberUids'])
          && request.resource.data.memberUids is list
          && request.auth.uid in request.resource.data.memberUids
          && !(request.auth.uid in resource.data.memberUids)
          && request.resource.data.memberUids.size() == resource.data.memberUids.size() + 1
          && request.resource.data.memberUids.hasAll(resource.data.memberUids)
          && exists(/databases/$(database)/documents/servers/$(serverId)/joinRequests/$(request.auth.uid))
          && get(/databases/$(database)/documents/servers/$(serverId)/joinRequests/$(request.auth.uid)).data.uid == request.auth.uid
        )
      );
      allow delete: if request.auth != null && resource.data.ownerUid == request.auth.uid;
      function isServerMember() {
        return request.auth != null
          && request.auth.uid in get(/databases/$(database)/documents/servers/$(serverId)).data.memberUids;
      }
      function isServerOwner() {
        return request.auth != null
          && get(/databases/$(database)/documents/servers/$(serverId)).data.ownerUid == request.auth.uid;
      }
      function hasServerPermission(permission) {
        let memberPath = /databases/$(database)/documents/servers/$(serverId)/members/$(request.auth.uid);
        return isServerMember()
          && exists(memberPath)
          && (
            (get(memberPath).data.permissions is list
              && get(memberPath).data.permissions.hasAny(['*', permission]))
            || permission in ['viewChannels', 'sendMessages', 'connectVoice', 'speak']
          );
      }

      match /roles/{roleId} {
        allow read: if isServerMember();
        allow create, update, delete: if isServerOwner();
      }

      match /members/{memberUid} {
        allow read: if isServerMember();
        allow create: if request.auth != null
          && request.resource.data.keys().hasOnly(['uid', 'displayName', 'roleIds', 'permissions', 'joinedAt'])
          && request.resource.data.uid == memberUid
          && request.resource.data.roleIds is list
          && (
            (
              request.auth.uid == memberUid
              && memberUid in getAfter(/databases/$(database)/documents/servers/$(serverId)).data.memberUids
              && !isServerOwner()
              && request.resource.data.roleIds.size() == 1
              && request.resource.data.roleIds[0] == 'member'
              && request.resource.data.permissions is list
              && request.resource.data.permissions.hasOnly(['viewChannels', 'sendMessages', 'connectVoice', 'speak'])
            )
            ||
            (
              isServerOwner()
              && memberUid in getAfter(/databases/$(database)/documents/servers/$(serverId)).data.memberUids
              && request.resource.data.roleIds.size() <= 20
              && request.resource.data.permissions is list
              && request.resource.data.permissions.size() <= 40
            )
          );
        allow update: if (
          isServerOwner()
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['roleIds', 'permissions'])
          && request.resource.data.roleIds is list
          && request.resource.data.roleIds.size() <= 20
          && request.resource.data.permissions is list
          && request.resource.data.permissions.size() <= 40
        ) || (
          request.auth != null
          && request.auth.uid == memberUid
          && isServerMember()
          && request.resource.data.uid == memberUid
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['displayName', 'joinedAt'])
        );
        allow delete: if request.auth != null
          && (request.auth.uid == memberUid || isServerOwner());
      }

      match /bans/{memberUid} {
        allow read: if isServerOwner() || (request.auth != null && request.auth.uid == memberUid);
        allow create: if isServerOwner()
          && request.resource.data.keys().hasOnly(['uid', 'displayName', 'bannedBy', 'createdAt'])
          && request.resource.data.uid == memberUid
          && request.resource.data.bannedBy == request.auth.uid
          && request.resource.data.createdAt == request.time;
        allow update: if false;
        allow delete: if isServerOwner();
      }
      match /timeouts/{memberUid} {
        allow read: if isServerOwner() || (request.auth != null && request.auth.uid == memberUid);
        allow create: if isServerOwner()
          && request.resource.data.keys().hasOnly(['uid', 'displayName', 'timedOutBy', 'timeoutUntil', 'createdAt'])
          && request.resource.data.uid == memberUid
          && request.resource.data.timedOutBy == request.auth.uid
          && request.resource.data.timeoutUntil is number
          && request.resource.data.timeoutUntil > 0
          && request.resource.data.createdAt == request.time;
        allow update: if isServerOwner()
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['timeoutUntil', 'timedOutBy', 'createdAt'])
          && request.resource.data.timedOutBy == request.auth.uid
          && request.resource.data.timeoutUntil is number
          && request.resource.data.timeoutUntil > 0
          && request.resource.data.createdAt == request.time;
        allow delete: if isServerOwner();
      }
      match /auditLogs/{entryId} {
        allow read: if isServerOwner();
        allow create: if isServerOwner()
          && request.resource.data.keys().hasOnly(['action', 'targetUid', 'targetName', 'actorUid', 'actorName', 'createdAt'])
          && request.resource.data.action in ['member_banned', 'member_timed_out', 'member_unbanned', 'member_timeout_ended', 'member_removed']
          && request.resource.data.actorUid == request.auth.uid
          && request.resource.data.actorName is string
          && request.resource.data.actorName.size() > 0
          && request.resource.data.actorName.size() <= 100
          && request.resource.data.targetUid is string
          && request.resource.data.createdAt == request.time;
        allow update, delete: if false;
      }

      match /channels/{channelId} {
        allow read: if isServerMember();
        allow create: if isServerMember()
          && (isServerOwner() || hasServerPermission('manageChannels'))
          && request.resource.data.keys().hasOnly([
            'name', 'nameLower', 'type', 'createdBy', 'createdAt', 'parentCategoryId'
          ])
          && request.resource.data.name is string
          && request.resource.data.name.size() >= 1
          && request.resource.data.name.size() <= 40
          && request.resource.data.nameLower is string
          && request.resource.data.type in ['text', 'voice', 'category']
          && request.resource.data.createdBy == request.auth.uid
          && request.resource.data.createdAt == request.time;
        allow update: if isServerOwner() || (
          hasServerPermission('manageChannels')
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['name', 'nameLower'])
          && request.resource.data.name is string
          && request.resource.data.name.size() >= 1
          && request.resource.data.name.size() <= 40
          && request.resource.data.nameLower is string
        );
        allow delete: if isServerOwner() || hasServerPermission('manageChannels');

        match /messages/{messageId} {
          allow read: if isServerMember();
          allow create: if isMemberAccount()
            && isServerMember()
            && (isServerOwner() || hasServerPermission('sendMessages'))
            && request.resource.data.keys().hasOnly([
              'uid', 'username', 'displayName', 'text', 'timestamp', 'replyTo'
            ])
            && (!('replyTo' in request.resource.data) || (
              request.resource.data.replyTo is map
              && request.resource.data.replyTo.keys().hasOnly(['id', 'uid', 'username', 'text'])
              && request.resource.data.replyTo.id is string
              && request.resource.data.replyTo.id.size() <= 160
              && request.resource.data.replyTo.uid is string
              && request.resource.data.replyTo.uid.size() <= 128
              && request.resource.data.replyTo.username is string
              && request.resource.data.replyTo.username.size() <= 80
              && request.resource.data.replyTo.text is string
              && request.resource.data.replyTo.text.size() <= 180
            ))
            && request.resource.data.uid == request.auth.uid
            // Enforce server timeouts at the database layer so clients cannot bypass them.
            && (
              !exists(/databases/$(database)/documents/servers/$(serverId)/timeouts/$(request.auth.uid))
              || get(/databases/$(database)/documents/servers/$(serverId)/timeouts/$(request.auth.uid)).data.timeoutUntil <= request.time.toMillis()
            )
            && (
              ('username' in request.resource.data
                && request.resource.data.username is string
                && request.resource.data.username.size() > 0
                && request.resource.data.username.size() <= 30)
              || ('displayName' in request.resource.data
                && request.resource.data.displayName is string
                && request.resource.data.displayName.size() > 0
                && request.resource.data.displayName.size() <= 30)
            )
            && request.resource.data.text is string
            && request.resource.data.text.size() > 0
            && request.resource.data.text.size() <= 2000
            && request.resource.data.timestamp == request.time;
          allow update, delete: if isServerOwner() || hasServerPermission('manageMessages');
        }
      }

      match /events/{eventId} {
        allow read: if isServerMember();
        allow create: if isServerMember()
          && (isServerOwner() || hasServerPermission('manageEvents'))
          && request.resource.data.keys().hasOnly([
            'title', 'startsAt', 'details', 'createdBy', 'createdAt'
          ])
          && request.resource.data.title is string
          && request.resource.data.title.size() >= 1
          && request.resource.data.title.size() <= 80
          && request.resource.data.startsAt is string
          && request.resource.data.startsAt.size() <= 40
          && request.resource.data.details is string
          && request.resource.data.details.size() <= 1000
          && request.resource.data.createdBy == request.auth.uid
          && request.resource.data.createdAt == request.time;
        allow update: if isServerOwner() || (
          hasServerPermission('manageEvents')
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['title', 'startsAt', 'details'])
          && request.resource.data.title is string
          && request.resource.data.title.size() >= 1
          && request.resource.data.title.size() <= 80
          && request.resource.data.startsAt is string
          && request.resource.data.startsAt.size() <= 40
          && request.resource.data.details is string
          && request.resource.data.details.size() <= 1000
        );
        allow delete: if isServerOwner() || hasServerPermission('manageEvents');
      }

      match /invites/{inviteCode} {
        // Invitees fetch a known code from the link; invite collections cannot be enumerated.
        allow get: if request.auth != null;
        allow list: if false;
        allow create: if request.auth != null
          && (isServerMember() || isServerOwner())
          && request.resource.data.keys().hasAll(['code', 'createdBy', 'createdAt', 'channelId'])
          && request.resource.data.keys().hasOnly(['code', 'createdBy', 'createdAt', 'channelId', 'channelName', 'channelType'])
          && request.resource.data.code is string
          && request.resource.data.code == inviteCode
          && request.resource.data.code.size() >= 10
          && request.resource.data.code.size() <= 40
          && request.resource.data.createdBy == request.auth.uid
          && request.resource.data.createdAt == request.time
          && (request.resource.data.channelId == null || request.resource.data.channelId is string)
          && (!('channelName' in request.resource.data) || request.resource.data.channelName == null || request.resource.data.channelName is string)
          && (!('channelType' in request.resource.data) || request.resource.data.channelType in ['text', 'voice']);
        allow update: if false;
        allow delete: if isServerOwner() || hasServerPermission('manageInvites');
      }

      match /joinRequests/{memberUid} {
        allow create: if isMemberAccount()
          && request.auth.uid == memberUid
          && request.resource.data.keys().hasOnly(['uid', 'inviteCode', 'displayName', 'createdAt'])
          && request.resource.data.uid == memberUid
          && request.resource.data.inviteCode is string
          && request.resource.data.displayName is string
          && request.resource.data.displayName.size() > 0
          && request.resource.data.displayName.size() <= 80
          && request.resource.data.createdAt == request.time
          && (
            (request.resource.data.inviteCode.size() >= 4
              && request.resource.data.inviteCode.size() <= 40
              && (
                exists(/databases/$(database)/documents/servers/$(serverId)/invites/$(request.resource.data.inviteCode))
                || (
                  exists(/databases/$(database)/documents/inviteCodes/$(request.resource.data.inviteCode))
                  && get(/databases/$(database)/documents/inviteCodes/$(request.resource.data.inviteCode)).data.serverId == serverId
                )
              ))
            || (request.resource.data.inviteCode == 'public-discovery'
              && get(/databases/$(database)/documents/servers/$(serverId)).data.visibility == 'public')
            || (request.resource.data.inviteCode == 'private-discovery'
              && get(/databases/$(database)/documents/servers/$(serverId)).data.visibility == 'private')
          );
        allow read: if isServerOwner() || (request.auth != null && request.auth.uid == memberUid);
        allow update: if false;
        allow delete: if request.auth != null
          && (request.auth.uid == memberUid || isServerOwner());
      }
    }

    match /inviteCodes/{inviteCode} {
      allow get: if request.auth != null;
      allow list: if false;
      allow create: if isMemberAccount()
        && request.resource.data.keys().hasOnly(['code', 'serverId', 'channelId', 'channelName', 'channelType', 'createdBy', 'createdAt'])
        && request.resource.data.code is string
        && request.resource.data.code == inviteCode
        && request.resource.data.serverId is string
        // VIP-LOUNGE uses the reserved "default" route and has no /servers/default document.
        // Created-server invites still require verified owner/member access to that server.
        && (
          request.resource.data.serverId == 'default'
          || (
            exists(/databases/$(database)/documents/servers/$(request.resource.data.serverId))
            && (
              get(/databases/$(database)/documents/servers/$(request.resource.data.serverId)).data.ownerUid == request.auth.uid
              || request.auth.uid in get(/databases/$(database)/documents/servers/$(request.resource.data.serverId)).data.memberUids
            )
          )
        )
        && request.resource.data.createdBy == request.auth.uid
        && request.resource.data.createdAt == request.time
        && (!('channelId' in request.resource.data) || request.resource.data.channelId == null || request.resource.data.channelId is string)
        && (!('channelName' in request.resource.data) || request.resource.data.channelName == null || request.resource.data.channelName is string)
        && (!('channelType' in request.resource.data) || request.resource.data.channelType in ['text', 'voice']);
      allow update: if false;
      allow delete: if request.auth != null && resource.data.createdBy == request.auth.uid;
    }

    match /friendRequests/{requestId} {
      // A member may read their deterministic pair document even before it
      // exists, allowing friend-request send/accept to be race-safe.
      allow get: if request.auth != null
        && (!exists(/databases/$(database)/documents/friendRequests/$(requestId))
          || request.auth.uid == resource.data.senderUid
          || request.auth.uid == resource.data.recipientUid);
      allow list: if request.auth != null
        && (request.auth.uid == resource.data.senderUid
          || request.auth.uid == resource.data.recipientUid);
      allow create: if isMemberAccount()
        && request.resource.data.keys().hasOnly(['senderUid', 'recipientUid', 'createdAt'])
        && request.resource.data.senderUid == request.auth.uid
        && request.resource.data.recipientUid is string
        && request.resource.data.recipientUid != request.auth.uid
        && request.resource.data.createdAt == request.time;
      allow update: if false;
      allow delete: if request.auth != null
        && (request.auth.uid == resource.data.senderUid
          || request.auth.uid == resource.data.recipientUid);
    }

    match /friendRequestInbox/{recipientUid}/requests/{senderUid} {
      // Only the recipient can list/read their inbox; the sender may read their
      // own deterministic entry to make retries idempotent.
      allow get: if request.auth != null
        && (request.auth.uid == recipientUid || request.auth.uid == senderUid);
      allow list: if request.auth != null && request.auth.uid == recipientUid;
      allow create: if isMemberAccount()
        && request.auth.uid == senderUid
        && senderUid != recipientUid
        && request.resource.data.keys().hasOnly(['senderUid', 'recipientUid', 'createdAt'])
        && request.resource.data.senderUid == senderUid
        && request.resource.data.recipientUid == recipientUid
        && request.resource.data.createdAt == request.time;
      allow update: if false;
      allow delete: if request.auth != null
        && (request.auth.uid == recipientUid || request.auth.uid == senderUid);
    }

    match /friendships/{friendshipId} {
      allow get, list: if request.auth != null
        && request.auth.uid in resource.data.participants;
      allow create: if isMemberAccount()
        && request.resource.data.keys().hasOnly(['participants', 'initiatedBy', 'createdAt'])
        && request.resource.data.participants is list
        && request.resource.data.participants.size() == 2
        && request.auth.uid in request.resource.data.participants
        && request.resource.data.participants[0] != request.resource.data.participants[1]
        && request.resource.data.initiatedBy == request.auth.uid
        && request.resource.data.createdAt == request.time;
      allow update: if false;
      allow delete: if request.auth != null
        && request.auth.uid in resource.data.participants;
    }

    match /blocks/{userId}/members/{memberUid} {
      allow get, list: if request.auth != null && request.auth.uid == userId;
      allow create: if isMemberAccount()
        && request.auth.uid == userId && memberUid != userId
        && request.resource.data.keys().hasOnly(['uid', 'memberUid', 'createdAt'])
        && request.resource.data.uid == userId
        && request.resource.data.memberUid == memberUid
        && request.resource.data.createdAt == request.time;
      allow update: if false;
      allow delete: if request.auth != null && request.auth.uid == userId;
    }

    match /dmContacts/{userId}/members/{memberUid} {
      allow get, list: if request.auth != null && request.auth.uid == userId;
      allow create, update: if request.auth != null
        && request.auth.uid == userId && memberUid != userId
        && request.resource.data.keys().hasOnly(['ownerUid', 'memberUid', 'updatedAt'])
        && request.resource.data.ownerUid == userId
        && request.resource.data.memberUid == memberUid
        && request.resource.data.updatedAt == request.time;
      allow delete: if request.auth != null && request.auth.uid == userId;
    }

    match /dmHidden/{userId}/members/{memberUid} {
      allow get, list: if request.auth != null && request.auth.uid == userId;
      allow create, update: if isMemberAccount()
        && request.auth.uid == userId && memberUid != userId
        && request.resource.data.keys().hasOnly(['uid', 'memberUid', 'hiddenAt'])
        && request.resource.data.uid == userId
        && request.resource.data.memberUid == memberUid
        && request.resource.data.hiddenAt == request.time;
      allow delete: if request.auth != null && request.auth.uid == userId;
    }

    match /memberReports/{reportId} {
      allow create: if isMemberAccount()
        && request.resource.data.keys().hasOnly(['reporterUid', 'reportedUid', 'reason', 'createdAt'])
        && request.resource.data.reporterUid == request.auth.uid
        && request.resource.data.reportedUid is string
        && request.resource.data.reportedUid != request.auth.uid
        && request.resource.data.reason is string
        && request.resource.data.reason.size() > 0
        && request.resource.data.reason.size() <= 500
        && request.resource.data.createdAt == request.time;
      allow read, update, delete: if false;
    }

    match /conversations/{conversationId} {
      allow get: if request.auth != null
        && (
          !exists(
            /databases/$(database)/documents/conversations/$(conversationId)
          )
          || request.auth.uid in resource.data.participantUids
        );

      allow list: if request.auth != null
        && request.auth.uid in resource.data.participantUids;

      function dmIsNotBlocked(otherUid) {
        return !exists(/databases/$(database)/documents/blocks/$(request.auth.uid)/members/$(otherUid))
          && !exists(/databases/$(database)/documents/blocks/$(otherUid)/members/$(request.auth.uid));
      }

      allow create: if isMemberAccount()
        && request.resource.data.keys().hasAll([
          'participantUids', 'createdAt'
        ])
        && request.resource.data.keys().hasOnly([
          'participantUids', 'createdAt'
        ])
        && request.resource.data.participantUids is list
        && request.resource.data.participantUids.size() == 2
        && request.auth.uid in request.resource.data.participantUids
        && request.resource.data.participantUids[0]
          != request.resource.data.participantUids[1]
        && dmIsNotBlocked(
          request.resource.data.participantUids[0] == request.auth.uid
            ? request.resource.data.participantUids[1]
            : request.resource.data.participantUids[0]
        )
        && request.resource.data.createdAt == request.time;

      allow update, delete: if false;

      match /messages/{messageId} {
        function isConversationParticipant() {
          return request.auth != null
            && request.auth.uid in get(
              /databases/$(database)/documents/conversations/$(conversationId)
            ).data.participantUids;
        }

        allow read: if isConversationParticipant();

        allow create: if isMemberAccount() && isConversationParticipant()
          && request.resource.data.keys().hasAll([
            'uid', 'username', 'text', 'timestamp'
          ])
          && request.resource.data.keys().hasOnly([
            'uid', 'username', 'text', 'timestamp'
          ])
          && request.resource.data.uid == request.auth.uid
          && request.resource.data.username is string
          && request.resource.data.username.size() > 0
          && request.resource.data.username.size() <= 30
          && request.resource.data.text is string
          && request.resource.data.text.size() > 0
          && request.resource.data.text.size() <= 2000
          && request.resource.data.timestamp == request.time
          && dmIsNotBlocked(
            get(/databases/$(database)/documents/conversations/$(conversationId)).data.participantUids[0] == request.auth.uid
              ? get(/databases/$(database)/documents/conversations/$(conversationId)).data.participantUids[1]
              : get(/databases/$(database)/documents/conversations/$(conversationId)).data.participantUids[0]
          );

        allow update, delete: if false;
      }
    }

    // Default VIP-LOUNGE voice channel text chat. Separate from created-server messages.
    match /voiceRooms/{roomId}/messages/{messageId} {
      allow read: if isMemberAccount();
      allow create: if isMemberAccount()
        && request.resource.data.keys().hasAll(['uid', 'name', 'text', 'createdAt'])
        && request.resource.data.keys().hasOnly(['uid', 'name', 'text', 'createdAt'])
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.name is string
        && request.resource.data.name.size() > 0
        && request.resource.data.name.size() <= 80
        && request.resource.data.text is string
        && request.resource.data.text.size() > 0
        && request.resource.data.text.size() <= 2000
        && request.resource.data.createdAt == request.time;
      allow update, delete: if false;
    }

    match /voiceRooms/{roomId}/participants/{userId} {
      allow read: if request.auth != null;

      allow create, update: if request.auth != null
        && request.auth.uid == userId
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.name is string
        && request.resource.data.name.size() > 0
        && request.resource.data.name.size() <= 80
        && request.resource.data.sessionId is string
        && request.resource.data.heartbeatAt is number
        && (!('cosmetics' in request.resource.data)
          || isValidProfileCosmetics(request.resource.data.cosmetics));

      allow delete: if request.auth != null
        && request.auth.uid == userId;
    }

    match /voiceRooms/{roomId}/apps/{appId} {
      function isVoiceParticipant() {
        return request.auth != null
          && exists(/databases/$(database)/documents/voiceRooms/$(roomId)/participants/$(request.auth.uid));
      }
      allow read: if isVoiceParticipant() && appId in ['whiteboard', 'poll', 'trivia', 'checklist', 'dice', 'wordchain', 'roomtimer'];
      allow create, update: if isVoiceParticipant() && appId == 'poll'
        && request.resource.data.keys().hasOnly(['question','options','createdBy','createdAt','nonce'])
        && request.resource.data.question is string
        && request.resource.data.question.size() > 0
        && request.resource.data.question.size() <= 160
        && request.resource.data.options is list
        && request.resource.data.options.size() >= 2
        && request.resource.data.options.size() <= 6
        && request.resource.data.createdBy == request.auth.uid
        && request.resource.data.createdAt is number
        && request.resource.data.nonce is string;
      allow delete: if false;
      match /strokes/{strokeId} {
        function isVoiceParticipant() {
          return request.auth != null
            && exists(/databases/$(database)/documents/voiceRooms/$(roomId)/participants/$(request.auth.uid));
        }
        allow read: if isVoiceParticipant();
        allow create: if isVoiceParticipant()
          && request.resource.data.keys().hasOnly(['uid','color','width','points','createdAt'])
          && request.resource.data.uid == request.auth.uid
          && request.resource.data.color is string
          && request.resource.data.color.matches('^#[0-9A-Fa-f]{6}$')
          && request.resource.data.width is number
          && request.resource.data.width >= 1 && request.resource.data.width <= 12
          && request.resource.data.points is list
          && request.resource.data.points.size() >= 1
          && request.resource.data.points.size() <= 100
          && request.resource.data.createdAt == request.time;
        allow update, delete: if isVoiceParticipant();
      }
      match /tasks/{taskId} {
        function isVoiceParticipant() {
          return request.auth != null
            && exists(/databases/$(database)/documents/voiceRooms/$(roomId)/participants/$(request.auth.uid));
        }
        allow read: if isVoiceParticipant() && appId == 'checklist';
        allow create: if isVoiceParticipant() && appId == 'checklist'
          && request.resource.data.keys().hasOnly(['uid','text','done','createdAt'])
          && request.resource.data.uid == request.auth.uid
          && request.resource.data.text is string
          && request.resource.data.text.size() > 0
          && request.resource.data.text.size() <= 120
          && request.resource.data.done == false
          && request.resource.data.createdAt is number;
        allow update: if isVoiceParticipant() && appId == 'checklist'
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['done'])
          && request.resource.data.done is bool;
        allow delete: if isVoiceParticipant() && appId == 'checklist' && resource.data.uid == request.auth.uid;
      }
      match /rolls/{rollId} {
        function isVoiceParticipant() {
          return request.auth != null
            && exists(/databases/$(database)/documents/voiceRooms/$(roomId)/participants/$(request.auth.uid));
        }
        allow read: if isVoiceParticipant() && appId == 'dice';
        allow create: if isVoiceParticipant() && appId == 'dice'
          && request.resource.data.keys().hasOnly(['uid','name','sides','results','createdAt'])
          && request.resource.data.uid == request.auth.uid
          && request.resource.data.name is string
          && request.resource.data.name.size() > 0
          && request.resource.data.name.size() <= 80
          && request.resource.data.sides in [4,6,8,10,12,20,100]
          && request.resource.data.results is list
          && request.resource.data.results.size() >= 1
          && request.resource.data.results.size() <= 5
          && request.resource.data.createdAt is number;
        allow update, delete: if false;
      }
      match /timer/{timerId} {
        function isVoiceParticipant() {
          return request.auth != null
            && exists(/databases/$(database)/documents/voiceRooms/$(roomId)/participants/$(request.auth.uid));
        }
        allow read: if isVoiceParticipant() && appId == 'roomtimer' && timerId == 'state';
        allow create, update: if isVoiceParticipant() && appId == 'roomtimer' && timerId == 'state'
          && request.resource.data.keys().hasOnly(['label','endsAt','createdBy','updatedAt','status'])
          && request.resource.data.label is string
          && request.resource.data.label.size() > 0
          && request.resource.data.label.size() <= 70
          && request.resource.data.endsAt is number
          && request.resource.data.createdBy == request.auth.uid
          && request.resource.data.updatedAt is number
          && request.resource.data.status in ['running','cancelled'];
        allow delete: if false;
      }
      match /words/{wordId} {
        function isVoiceParticipant() {
          return request.auth != null
            && exists(/databases/$(database)/documents/voiceRooms/$(roomId)/participants/$(request.auth.uid));
        }
        allow read: if isVoiceParticipant() && appId == 'wordchain';
        allow create: if isVoiceParticipant() && appId == 'wordchain'
          && request.resource.data.keys().hasOnly(['uid','name','word','createdAt'])
          && request.resource.data.uid == request.auth.uid
          && request.resource.data.name is string
          && request.resource.data.name.size() > 0
          && request.resource.data.name.size() <= 80
          && request.resource.data.word is string
          && request.resource.data.word.size() >= 2
          && request.resource.data.word.size() <= 24
          && request.resource.data.createdAt is number;
        allow update, delete: if false;
      }
      match /rounds/{roundId} {
        function isVoiceParticipant() {
          return request.auth != null
            && exists(/databases/$(database)/documents/voiceRooms/$(roomId)/participants/$(request.auth.uid));
        }
        allow read: if isVoiceParticipant() && appId == 'trivia';
        allow create: if isVoiceParticipant() && appId == 'trivia'
          && request.resource.data.keys().hasOnly(['question','options','correctIndex','createdBy','createdAt'])
          && request.resource.data.question is string
          && request.resource.data.question.size() > 0
          && request.resource.data.question.size() <= 200
          && request.resource.data.options is list
          && request.resource.data.options.size() == 4
          && request.resource.data.correctIndex is int
          && request.resource.data.correctIndex >= 0
          && request.resource.data.correctIndex <= 3
          && request.resource.data.createdBy == request.auth.uid
          && request.resource.data.createdAt is number;
        allow update, delete: if false;
        match /answers/{memberUid} {
          function isVoiceParticipant() {
            return request.auth != null
              && exists(/databases/$(database)/documents/voiceRooms/$(roomId)/participants/$(request.auth.uid));
          }
          allow read: if isVoiceParticipant() && appId == 'trivia';
          allow create: if isVoiceParticipant() && appId == 'trivia'
            && request.auth.uid == memberUid
            && request.resource.data.keys().hasOnly(['uid','optionIndex','createdAt'])
            && request.resource.data.uid == request.auth.uid
            && request.resource.data.optionIndex is int
            && request.resource.data.optionIndex >= 0
            && request.resource.data.optionIndex <= 3
            && request.resource.data.createdAt is number;
          allow update, delete: if false;
        }
      }
      match /votes/{memberUid} {
        function isVoiceParticipant() {
          return request.auth != null
            && exists(/databases/$(database)/documents/voiceRooms/$(roomId)/participants/$(request.auth.uid));
        }
        allow read: if isVoiceParticipant();
        allow create: if isVoiceParticipant()
          && request.auth.uid == memberUid
          && request.resource.data.keys().hasOnly(['uid','optionIndex','createdAt'])
          && request.resource.data.uid == request.auth.uid
          && request.resource.data.optionIndex is int
          && request.resource.data.optionIndex >= 0
          && request.resource.data.createdAt is number;
        allow update, delete: if false;
      }
    }

    match /voiceRooms/{roomId}/watch/state {
      function isVoiceParticipant() {
        return request.auth != null
          && exists(/databases/$(database)/documents/voiceRooms/$(roomId)/participants/$(request.auth.uid));
      }
      allow read: if request.auth != null;
      allow create, update: if isVoiceParticipant()
        && request.resource.data.keys().hasOnly(['videoId', 'action', 'position', 'updatedAt', 'updatedBy'])
        && (request.resource.data.videoId == null || request.resource.data.videoId is string)
        && request.resource.data.action in ['play', 'pause', 'clear']
        && request.resource.data.position is number
        && request.resource.data.updatedAt is number
        && request.resource.data.updatedBy == request.auth.uid;
      allow delete: if false;

      match /messages/{messageId} {
        function isVoiceParticipant() {
          return request.auth != null
            && exists(/databases/$(database)/documents/voiceRooms/$(roomId)/participants/$(request.auth.uid));
        }
        allow read: if isVoiceParticipant();
        allow create: if isVoiceParticipant()
          && request.resource.data.keys().hasOnly(['uid', 'name', 'text', 'createdAt'])
          && request.resource.data.uid == request.auth.uid
          && request.resource.data.name is string
          && request.resource.data.name.size() > 0
          && request.resource.data.name.size() <= 80
          && request.resource.data.text is string
          && request.resource.data.text.size() > 0
          && request.resource.data.text.size() <= 500
          && request.resource.data.createdAt == request.time;
        allow update, delete: if false;
      }
    }

    match /voiceRooms/{roomId}/watch/state/queue/{itemId} {
      function isVoiceParticipant() {
        return request.auth != null
          && exists(/databases/$(database)/documents/voiceRooms/$(roomId)/participants/$(request.auth.uid));
      }
      allow read: if isVoiceParticipant();
      allow create: if isVoiceParticipant()
        && request.resource.data.keys().hasOnly(['uid','name','title','videoId','thumbnail','votes','skipVotes','createdAt'])
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.name is string
        && request.resource.data.name.size() > 0
        && request.resource.data.name.size() <= 80
        && request.resource.data.title is string
        && request.resource.data.title.size() > 0
        && request.resource.data.title.size() <= 160
        && request.resource.data.videoId is string
        && request.resource.data.videoId.matches('^[A-Za-z0-9_-]{11}$')
        && request.resource.data.thumbnail is string
        && request.resource.data.thumbnail.size() <= 500
        && request.resource.data.votes is list
        && request.resource.data.votes.size() == 1
        && request.auth.uid in request.resource.data.votes
        && request.resource.data.skipVotes is list
        && request.resource.data.skipVotes.size() == 0
        && request.resource.data.createdAt == request.time;
      allow update: if isVoiceParticipant()
        && (
          (
            request.resource.data.diff(resource.data).affectedKeys().hasOnly(['votes'])
            && request.resource.data.votes is list
            && request.resource.data.votes.size() == resource.data.votes.size() + 1
            && request.resource.data.votes.hasAll(resource.data.votes)
            && request.auth.uid in request.resource.data.votes
            && !(request.auth.uid in resource.data.votes)
            && request.resource.data.get('skipVotes', []) == resource.data.get('skipVotes', [])
          )
          ||
          (
            request.resource.data.diff(resource.data).affectedKeys().hasOnly(['skipVotes'])
            && request.resource.data.get('votes', []) == resource.data.get('votes', [])
            && request.resource.data.skipVotes is list
            && request.resource.data.skipVotes.size() == resource.data.get('skipVotes', []).size() + 1
            && request.resource.data.skipVotes.hasAll(resource.data.get('skipVotes', []))
            && request.auth.uid in request.resource.data.skipVotes
            && !(request.auth.uid in resource.data.get('skipVotes', []))
          )
        );
      allow delete: if request.auth != null
        && (
          resource.data.uid == request.auth.uid
          || (isVoiceParticipant() && resource.data.get('skipVotes', []).size() >= 2)
        );
    }

    match /voiceRooms/{roomId}/watch/state/videos/{memberUid} {
      function isVoiceParticipant() {
        return request.auth != null
          && exists(/databases/$(database)/documents/voiceRooms/$(roomId)/participants/$(request.auth.uid));
      }
      allow read: if isVoiceParticipant();
      allow create, update: if isVoiceParticipant()
        && request.auth.uid == memberUid
        && request.resource.data.keys().hasOnly(['videoId','action','position','updatedAt','updatedBy','name'])
        && request.resource.data.videoId is string
        && request.resource.data.videoId.size() >= 6
        && request.resource.data.videoId.size() <= 20
        && request.resource.data.action in ['play','pause']
        && request.resource.data.position is number
        && request.resource.data.updatedAt is number
        && request.resource.data.updatedBy == request.auth.uid
        && request.resource.data.name is string
        && request.resource.data.name.size() > 0
        && request.resource.data.name.size() <= 80;
      // Owners may clean up their own Watch card even after voice presence is removed.
      allow delete: if request.auth != null && request.auth.uid == memberUid;
    }
    // Separate YouTube Music and YouTube cards; each member owns one card per source.
    match /voiceRooms/{roomId}/watch/state/activities/{activityId} {
      function isVoiceParticipant() {
        return request.auth != null
          && exists(/databases/$(database)/documents/voiceRooms/$(roomId)/participants/$(request.auth.uid));
      }
      function validActivity() {
        return request.resource.data.keys().hasOnly(['uid','name','sourceType','videoId','title','action','updatedAt','localOnly'])
          && request.resource.data.uid == request.auth.uid
          && request.resource.data.sourceType in ['music','video']
          && activityId == request.auth.uid + '_' + request.resource.data.sourceType
          && request.resource.data.videoId is string
          && request.resource.data.videoId.matches('^[A-Za-z0-9_-]{11}$')
          && request.resource.data.title is string
          && request.resource.data.title.size() > 0
          && request.resource.data.title.size() <= 160
          && request.resource.data.name is string
          && request.resource.data.name.size() > 0
          && request.resource.data.name.size() <= 80
          && request.resource.data.action == 'play'
          && request.resource.data.updatedAt is number
          && request.resource.data.localOnly is bool;
      }
      allow read: if isVoiceParticipant();
      allow create, update: if isVoiceParticipant() && validActivity();
      allow delete: if request.auth != null && resource.data.uid == request.auth.uid;
    }
    match /voiceRooms/{roomId}/calls/{callId} {
      allow read: if request.auth != null
        && (
          resource.data.callerUid == request.auth.uid
          || resource.data.calleeUid == request.auth.uid
        );

      allow create: if request.auth != null
        && request.resource.data.callerUid == request.auth.uid
        && request.resource.data.calleeUid is string
        && request.resource.data.calleeUid != request.auth.uid
        && request.resource.data.callerSessionId is string
        && request.resource.data.calleeSessionId is string
        && request.resource.data.offer == null
        && request.resource.data.answer == null
        && request.resource.data.createdAt is number;

      allow update: if request.auth != null
        && request.resource.data.callerUid == resource.data.callerUid
        && request.resource.data.calleeUid == resource.data.calleeUid
        && (
          (
            request.auth.uid == resource.data.callerUid
            && request.resource.data.diff(resource.data)
              .affectedKeys().hasOnly(['offer'])
            && request.resource.data.offer is map
            && request.resource.data.offer.type == 'offer'
            && request.resource.data.offer.sdp is string
          )
          ||
          (
            request.auth.uid == resource.data.calleeUid
            && request.resource.data.diff(resource.data)
              .affectedKeys().hasOnly(['answer'])
            && request.resource.data.answer is map
            && request.resource.data.answer.type == 'answer'
            && request.resource.data.answer.sdp is string
          )
        );

      allow delete: if request.auth != null
        && request.auth.uid == resource.data.callerUid;

      match /candidates/{candidateId} {
        function callData() {
          return get(
            /databases/$(database)/documents/voiceRooms/$(roomId)/calls/$(callId)
          ).data;
        }

        function isCallParticipant() {
          return request.auth != null
            && (
              callData().callerUid == request.auth.uid
              || callData().calleeUid == request.auth.uid
            );
        }

        allow read: if isCallParticipant();

        allow create: if isCallParticipant()
          && request.resource.data.uid == request.auth.uid
          && request.resource.data.candidate is map;

        allow update: if false;

        allow delete: if isCallParticipant()
          && resource.data.uid == request.auth.uid;
      }
    }

    // Private DM calling: each call is visible only to its two participants.
    match /dmCalls/{callId} {
      function isParticipant() {
        return isMemberAccount()
          && request.auth.uid in resource.data.participants;
      }
      // Incoming-call listener queries only by calleeUid, so Firestore can
      // authorize that query without a composite index. Other reads remain
      // restricted to the two call participants.
      allow read: if isParticipant()
        || (isMemberAccount() && request.auth.uid == resource.data.calleeUid);
      allow create: if isMemberAccount()
        && request.resource.data.keys().hasOnly(['callerUid','calleeUid','callerName','participants','callType','status','createdAt'])
        && request.resource.data.callerUid == request.auth.uid
        && request.resource.data.calleeUid is string
        && request.resource.data.calleeUid != request.auth.uid
        && request.resource.data.participants is list
        && request.resource.data.participants.size() == 2
        && request.resource.data.participants.hasAll([request.auth.uid,request.resource.data.calleeUid])
        && request.resource.data.callType in ['audio','video']
        && request.resource.data.status == 'ringing'
        && request.resource.data.createdAt == request.time;
      allow update: if isParticipant() && (
        (request.auth.uid == resource.data.callerUid
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['offer'])
          && request.resource.data.offer is map
          && request.resource.data.offer.type == 'offer'
          && request.resource.data.offer.sdp is string)
        || (request.auth.uid == resource.data.calleeUid
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['answer','status'])
          && request.resource.data.answer is map
          && request.resource.data.answer.type == 'answer'
          && request.resource.data.answer.sdp is string
          && request.resource.data.status == 'accepted')
        || (request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status'])
          && request.resource.data.status in ['ended','declined'])
      );
      allow delete: if false;
      match /{candidateCollection}/{candidateId} {
        function parentCall() {
          return get(/databases/$(database)/documents/dmCalls/$(callId)).data;
        }
        function participant() {
          return isMemberAccount() && request.auth.uid in parentCall().participants;
        }
        allow read: if participant() && candidateCollection in ['callerCandidates','calleeCandidates'];
        allow create: if participant()
          && candidateCollection in ['callerCandidates','calleeCandidates']
          && request.resource.data.keys().hasOnly(['candidate'])
          && request.resource.data.candidate is map;
        allow update, delete: if false;
      }
    }
    // Personal social cards are private to their owner.
    match /users/{userId}/socialCards/{platform} {
      function validSocialCard() {
        return request.resource.data.keys().hasOnly(['uid','name','platform','url','title','updatedAt','createdAt'])
          && request.resource.data.uid == request.auth.uid
          && request.resource.data.platform == platform
          && platform in ['tiktok','instagram','youtube','x','facebook','reddit','twitch']
          && request.resource.data.name is string
          && request.resource.data.name.size() > 0
          && request.resource.data.name.size() <= 80
          && request.resource.data.url is string
          && request.resource.data.url.size() <= 2000
          && request.resource.data.url.matches('^https://.*')
          && request.resource.data.title is string
          && request.resource.data.title.size() > 0
          && request.resource.data.title.size() <= 120
          && request.resource.data.updatedAt is number
          && request.resource.data.createdAt == request.time;
      }
      allow read: if request.auth != null && request.auth.uid == userId;
      allow create, update: if isMemberAccount() && request.auth.uid == userId && validSocialCard();
      allow delete: if request.auth != null && request.auth.uid == userId;
    }

    // Social cards shared only with current members of the matching voice room.
    match /voiceRooms/{roomId}/socialCards/{cardId} {
      function isVoiceParticipant() {
        return isMemberAccount()
          && exists(/databases/$(database)/documents/voiceRooms/$(roomId)/participants/$(request.auth.uid));
      }
      function validSocialCard() {
        return request.resource.data.keys().hasOnly(['uid','name','platform','url','title','updatedAt','createdAt'])
          && request.resource.data.uid == request.auth.uid
          && cardId == request.auth.uid + '_' + request.resource.data.platform
          && request.resource.data.platform in ['tiktok','instagram','youtube','x','facebook','reddit','twitch']
          && request.resource.data.name is string
          && request.resource.data.name.size() > 0
          && request.resource.data.name.size() <= 80
          && request.resource.data.url is string
          && request.resource.data.url.size() <= 2000
          && request.resource.data.url.matches('^https://.*')
          && request.resource.data.title is string
          && request.resource.data.title.size() > 0
          && request.resource.data.title.size() <= 120
          && request.resource.data.updatedAt is number
          && request.resource.data.createdAt == request.time;
      }
      allow read: if isVoiceParticipant();
      allow create, update: if isVoiceParticipant() && validSocialCard();
      allow delete: if isVoiceParticipant() && resource.data.uid == request.auth.uid;
    }

    // Premium cosmetics entitlements: user can read their own flags; client writes forbidden.
    match /premiumEntitlements/{userId} {
      allow read: if request.auth != null && request.auth.uid == userId;
      allow write: if false;
    }
  }
}