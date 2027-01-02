// Tactical WW1 HUD & Overlay UI controller

export class HUDController {
  constructor() {
    this.el = {
      hud: document.getElementById('hud'),
      menuOverlay: document.getElementById('menu-overlay'),
      pauseOverlay: document.getElementById('pause-overlay'),
      endOverlay: document.getElementById('end-overlay'),

      vignetteSuppression: document.getElementById('vignette-suppression'),
      vignetteDamage: document.getElementById('vignette-damage'),

      scoreboardBar: document.getElementById('scoreboard-bar'),
      defenseBar: document.getElementById('defense-bar'),
      campaignBar: document.getElementById('campaign-bar'),
      ddayBar: document.getElementById('dday-bar'),
      ddayObj: document.getElementById('dday-obj'),
      ddayRemaining: document.getElementById('dday-remaining'),
      ddayKills: document.getElementById('dday-kills'),
      ddaySquad: document.getElementById('dday-squad'),
      campLandmark: document.getElementById('camp-landmark'),
      campMinesNum: document.getElementById('camp-mines-num'),
      campWatches: document.getElementById('camp-watches'),
      campCigars: document.getElementById('camp-cigars'),
      campGold: document.getElementById('camp-gold'),
      campValue: document.getElementById('camp-value'),
      proxBubbles: document.getElementById('prox-bubbles'),
      proxEdgeLeft: document.getElementById('prox-edge-left'),
      proxEdgeRight: document.getElementById('prox-edge-right'),
      proxChatPanel: document.getElementById('prox-chat-panel'),
      proxEarshot: document.getElementById('prox-earshot'),
      proxChatList: document.getElementById('prox-chat-list'),
      proxChatInputWrap: document.getElementById('prox-chat-input-wrap'),
      proxChatInput: document.getElementById('prox-chat-input'),
      proxCoopStatus: document.getElementById('prox-coop-status'),
      proxMicBadge: document.getElementById('prox-mic-badge'),
      coopOverlay: document.getElementById('coop-overlay'),
      coopModalStatus: document.getElementById('coop-modal-status'),
      coopRoomCode: document.getElementById('coop-room-code'),
      coopShareWrap: document.getElementById('coop-share-wrap'),
      btnCoopLeave: document.getElementById('btn-coop-leave'),
      btnCoopMic: document.getElementById('btn-coop-mic'),
      trinketToast: document.getElementById('trinket-toast'),
      ttCat: document.getElementById('tt-cat'),
      ttName: document.getElementById('tt-name'),
      ttNote: document.getElementById('tt-note'),
      satchelOverlay: document.getElementById('satchel-overlay'),
      satchelMines: document.getElementById('satchel-mines'),
      satchelTrinkets: document.getElementById('satchel-trinkets'),
      satchelValue: document.getElementById('satchel-value'),
      satchelGrid: document.getElementById('satchel-grid'),
      hudKeyHints: document.getElementById('hud-key-hints'),
      defWaveLabel: document.getElementById('def-wave-label'),
      defWaveTitle: document.getElementById('def-wave-title'),
      defRemaining: document.getElementById('def-remaining'),
      defKillsLabel: document.getElementById('def-kills-label'),
      defSideLabel: document.getElementById('def-side-label'),
      scoreAllies: document.getElementById('score-allies'),
      scoreCentral: document.getElementById('score-central'),
      roundLabel: document.getElementById('round-label'),
      pipUs0: document.getElementById('pip-us-0'),
      pipUs1: document.getElementById('pip-us-1'),
      pipDe0: document.getElementById('pip-de-0'),
      pipDe1: document.getElementById('pip-de-1'),
      tagUs0: document.getElementById('tag-us-0'),
      tagUs1: document.getElementById('tag-us-1'),
      tagDe0: document.getElementById('tag-de-0'),
      tagDe1: document.getElementById('tag-de-1'),
      glyphUs0: document.getElementById('glyph-us-0'),
      glyphUs1: document.getElementById('glyph-us-1'),
      glyphDe0: document.getElementById('glyph-de-0'),
      glyphDe1: document.getElementById('glyph-de-1'),

      killFeed: document.getElementById('kill-feed'),
      crosshair: document.getElementById('crosshair'),
      hitmarker: document.getElementById('hitmarker'),
      headshotPopup: document.getElementById('headshot-popup'),
      grenadeWarning: document.getElementById('grenade-warning'),
      interactPrompt: document.getElementById('interact-prompt'),
      spectatorBanner: document.getElementById('spectator-banner'),

      roundBanner: document.getElementById('round-banner'),
      rbKicker: document.getElementById('rb-kicker'),
      rbTitle: document.getElementById('rb-title'),
      rbSub: document.getElementById('rb-sub'),
      rbStats: document.getElementById('rb-stats'),
      rbActions: document.getElementById('rb-actions'),
      rbWalkHint: document.getElementById('rb-walk-hint'),
      btnSplashPrimary: document.getElementById('btn-splash-primary'),
      btnSplashSecondary: document.getElementById('btn-splash-secondary'),
      btnSplashMenu: document.getElementById('btn-splash-menu'),

      reloadWrap: document.getElementById('reload-bar-wrap'),
      reloadLabel: document.getElementById('reload-label'),
      reloadFill: document.getElementById('reload-fill'),
      radioCallout: document.getElementById('radio-callout'),

      allyCard: document.getElementById('ally-card'),
      allyNameLabel: document.getElementById('ally-name-label'),
      allyHp: document.getElementById('ally-hp'),
      allyState: document.getElementById('ally-state'),
      postureBadge: document.getElementById('posture-badge'),
      hpValue: document.getElementById('hp-value'),
      hpFill: document.getElementById('hp-fill'),

      weaponName: document.getElementById('weapon-name'),
      heatWrap: document.getElementById('heat-wrap'),
      heatLabel: document.getElementById('heat-label'),
      heatPct: document.getElementById('heat-pct'),
      heatFill: document.getElementById('heat-fill'),
      bulletPips: document.getElementById('bullet-pips'),
      ammoMag: document.getElementById('ammo-mag'),
      ammoRes: document.getElementById('ammo-res'),
      grenadePill: document.getElementById('grenade-pill'),
      whistlePill: document.getElementById('whistle-pill'),

      endKicker: document.getElementById('end-kicker'),
      endTitle: document.getElementById('end-title'),
      endScore: document.getElementById('end-score'),
      statKills: document.getElementById('stat-kills'),
      statHeadshots: document.getElementById('stat-headshots'),
      statAcc: document.getElementById('stat-acc'),
      statAllyKills: document.getElementById('stat-ally-kills'),
      statLbl1: document.getElementById('stat-lbl-1'),
      statLbl2: document.getElementById('stat-lbl-2'),
      statLbl3: document.getElementById('stat-lbl-3'),
      statAllyLabel: document.getElementById('stat-ally-label'),
    };

    this.hitmarkerTimer = 0;
    this.headshotTimer = 0;
    this.calloutTimer = 0;
    this.trinketToastTimer = 0;
    this.lastRenderedChatId = -1;
    this.lastRenderedMagSize = -1;
    this.lastRenderedAmmo = -1;
    this.factionId = 'us';
  }

  configureFaction(faction) {
    this.factionId = faction.id;
    const isGerman = faction.id === 'german';

    this.el.allyNameLabel.textContent = faction.allyProfile.name.toUpperCase();
    this.el.spectatorBanner.textContent = `FALLEN IN ACTION — WATCHING ${faction.allyProfile.name.toUpperCase()}`;
    this.el.statAllyLabel.textContent = `${faction.allyProfile.shortName.toUpperCase()} KILLS`;

    if (!isGerman) {
      this.el.tagUs0.textContent = 'YOU';
      this.el.tagUs1.textContent = 'DAVIES';
      this.el.tagDe0.textContent = 'WEBER';
      this.el.tagDe1.textContent = 'BRANDT';
      this.el.glyphUs0.className = 'helmet-glyph brodie';
      this.el.glyphUs1.className = 'helmet-glyph brodie';
      this.el.glyphDe0.className = 'helmet-glyph stahlhelm';
      this.el.glyphDe1.className = 'helmet-glyph pickelhaube';
    } else {
      this.el.tagUs0.textContent = 'DAVIES';
      this.el.tagUs1.textContent = 'MILLER';
      this.el.tagDe0.textContent = 'YOU';
      this.el.tagDe1.textContent = 'WEBER';
      this.el.glyphUs0.className = 'helmet-glyph brodie';
      this.el.glyphUs1.className = 'helmet-glyph brodie';
      this.el.glyphDe0.className = 'helmet-glyph pickelhaube';
      this.el.glyphDe1.className = 'helmet-glyph stahlhelm';
    }
  }

  setScreen(mode) {
    // mode: 'menu' | 'playing' | 'paused' | 'ended'
    this.el.menuOverlay.classList.toggle('hidden', mode !== 'menu');
    this.el.pauseOverlay.classList.toggle('hidden', mode !== 'paused');
    this.el.endOverlay.classList.toggle('hidden', mode !== 'ended');
    this.el.hud.classList.toggle('hidden', mode === 'menu');
  }

  showRoundBanner(kicker, title, subtitle, tone = 'neutral') {
    this.el.rbKicker.textContent = kicker;
    this.el.rbTitle.textContent = title;
    this.el.rbTitle.className = 'rb-title' + (tone !== 'neutral' ? ` ${tone}` : '');
    this.el.rbSub.textContent = subtitle;
    this.el.roundBanner.classList.remove('interactive');
    if (this.el.rbStats) this.el.rbStats.classList.add('hidden');
    if (this.el.rbActions) this.el.rbActions.classList.add('hidden');
    if (this.el.rbWalkHint) this.el.rbWalkHint.classList.add('hidden');
    this.el.roundBanner.classList.remove('hidden');
  }

  showEndSplash({
    kicker,
    title,
    subtitle,
    tone = 'neutral',
    statsHtml = '',
    primaryLabel = 'RETRY [ENTER]',
    secondaryLabel = '',
    showMenu = true,
    canWalk = true,
  }) {
    this.el.rbKicker.textContent = kicker;
    this.el.rbTitle.textContent = title;
    this.el.rbTitle.className = 'rb-title' + (tone !== 'neutral' ? ` ${tone}` : '');
    this.el.rbSub.textContent = subtitle;
    if (this.el.rbStats) {
      this.el.rbStats.innerHTML = statsHtml;
      this.el.rbStats.classList.toggle('hidden', !statsHtml);
    }
    if (this.el.btnSplashPrimary) {
      this.el.btnSplashPrimary.textContent = primaryLabel;
      this.el.btnSplashPrimary.classList.toggle('hidden', !primaryLabel);
    }
    if (this.el.btnSplashSecondary) {
      this.el.btnSplashSecondary.textContent = secondaryLabel;
      this.el.btnSplashSecondary.classList.toggle('hidden', !secondaryLabel);
    }
    if (this.el.btnSplashMenu) {
      this.el.btnSplashMenu.classList.toggle('hidden', !showMenu);
    }
    if (this.el.rbActions) this.el.rbActions.classList.remove('hidden');
    if (this.el.rbWalkHint) {
      this.el.rbWalkHint.textContent = canWalk
        ? 'WALK AROUND FREELY (WASD / SPACE) • CLICK BATTLEFIELD TO LOOK • [ESC] FREE CURSOR'
        : 'KILLED IN ACTION • PRESS [ENTER] TO RETRY OR CHOOSE AN OPTION ABOVE';
      this.el.rbWalkHint.classList.remove('hidden');
    }
    this.el.roundBanner.classList.add('interactive');
    this.el.roundBanner.classList.remove('hidden');
  }

  hideRoundBanner() {
    this.el.roundBanner.classList.add('hidden');
    this.el.roundBanner.classList.remove('interactive');
    if (this.el.rbStats) this.el.rbStats.classList.add('hidden');
    if (this.el.rbActions) this.el.rbActions.classList.add('hidden');
    if (this.el.rbWalkHint) this.el.rbWalkHint.classList.add('hidden');
  }

  showHitmarker(isHeadshot) {
    this.hitmarkerTimer = isHeadshot ? 0.34 : 0.2;
    this.el.hitmarker.classList.add('active');
    this.el.hitmarker.classList.toggle('headshot', isHeadshot);
    if (isHeadshot) {
      this.headshotTimer = 0.85;
      this.el.headshotPopup.classList.add('active');
    }
  }

  showCallout(text) {
    this.el.radioCallout.textContent = text;
    this.el.radioCallout.classList.add('visible');
    this.calloutTimer = 3.8;
  }

  addKillFeed(killerName, killerTeam, victimName, victimTeam, detail = '') {
    const item = document.createElement('div');
    item.className = 'kill-item';
    const kCls = killerTeam === 'allies' ? 'k-allies' : 'k-central';
    const vCls = victimTeam === 'allies' ? 'k-allies' : 'k-central';
    const tag = detail ? `<span class="k-hs">[${detail}]</span>` : '';
    item.innerHTML = `<span class="${kCls}">${killerName}</span> ⌖ <span class="${vCls}">${victimName}</span>${tag}`;
    this.el.killFeed.prepend(item);

    while (this.el.killFeed.children.length > 4) {
      this.el.killFeed.lastChild.remove();
    }
    setTimeout(() => {
      item.style.opacity = '0';
      item.style.transition = 'opacity 0.4s';
      setTimeout(() => item.remove(), 420);
    }, 5200);
  }

  updateCoopStatus(st) {
    if (!st) return;
    if (this.el.proxCoopStatus) {
      this.el.proxCoopStatus.textContent = st.connected
        ? `ROOM ${st.roomCode} • ${st.peerCount + 1} WALKERS`
        : 'SOLO PATROL • [P] CO-OP';
    }
    if (this.el.coopModalStatus) {
      this.el.coopModalStatus.textContent = st.statusText;
    }
    if (this.el.coopShareWrap && this.el.coopRoomCode) {
      this.el.coopShareWrap.classList.toggle('hidden', !st.connected || !st.roomCode);
      this.el.coopRoomCode.textContent = st.roomCode || '----';
    }
    if (this.el.btnCoopLeave) {
      this.el.btnCoopLeave.classList.toggle('hidden', !st.connected);
    }
    const micLive = st.micEnabled && !st.micMuted;
    if (this.el.proxMicBadge) {
      this.el.proxMicBadge.textContent = micLive ? '3D MIC LIVE [M]' : st.micEnabled ? 'MIC MUTED [M]' : 'MIC OFF [M]';
      this.el.proxMicBadge.className = micLive ? 'mic-live' : 'mic-off';
    }
    if (this.el.btnCoopMic) {
      this.el.btnCoopMic.textContent = micLive ? 'MUTE 3D MIC [M]' : 'ENABLE 3D MIC [M]';
    }
  }

  showTrinketToast(trinket) {
    this.el.ttCat.textContent = `${trinket.catLabel} FOUND • +${trinket.value} ₣`;
    this.el.ttName.textContent = trinket.name;
    this.el.ttNote.textContent = trinket.note;
    this.el.trinketToast.classList.remove('hidden');
    this.trinketToastTimer = 4.6;
  }

  renderSatchel(campaign) {
    const entries = campaign.getJournalEntries();
    this.el.satchelMines.textContent = `${campaign.minesDefused} / ${campaign.mines.length}`;
    this.el.satchelTrinkets.textContent = `${campaign.collectedIds.size} / ${entries.length}`;
    this.el.satchelValue.textContent = `${campaign.totalGoldValue} ₣`;
    this.el.satchelGrid.innerHTML = entries
      .map((item) => {
        const meta = item.collected
          ? `${item.value} ₣ • ${item.note}`
          : `Unclaimed • Check ${item.landmark}`;
        return `<div class="satchel-item ${item.collected ? 'found' : ''}">
          <div class="si-cat">${item.catLabel} ${item.collected ? '✓' : ''}</div>
          <div class="si-name">${item.collected ? item.name : '??? Undiscovered'}</div>
          <div class="si-meta">${meta}</div>
        </div>`;
      })
      .join('');
  }

  showCampaignSummary(campaign, faction) {
    const counts = campaign.getTrinketCategoryCounts();
    const allDone =
      campaign.minesDefused >= campaign.mines.length &&
      campaign.collectedIds.size >= campaign.trinkets.length;
    this.el.endKicker.textContent = allDone ? 'SECTOR 100% CLEARED' : 'WALKING PATROL COMPLETE';
    this.el.endTitle.textContent = `${faction.shortLabel} PATROL TALLY`;
    this.el.endTitle.style.color = '#96c77c';
    this.el.endScore.textContent = `${campaign.totalGoldValue} ₣ HAUL`;
    if (this.el.statLbl1) this.el.statLbl1.textContent = 'MINES DEFUSED';
    if (this.el.statLbl2) this.el.statLbl2.textContent = 'RARE WATCHES';
    if (this.el.statLbl3) this.el.statLbl3.textContent = 'FINE CIGARS';
    this.el.statAllyLabel.textContent = 'EURO GOLD';
    this.el.statKills.textContent = `${campaign.minesDefused}/${campaign.mines.length}`;
    this.el.statHeadshots.textContent = `${counts.watch}/4`;
    this.el.statAcc.textContent = `${counts.cigar}/4`;
    this.el.statAllyKills.textContent = `${counts.gold}/4`;
    this.setScreen('ended');
  }

  showMatchSummary(won, alliesScore, centralScore, stats, faction) {
    if (this.el.statLbl1) this.el.statLbl1.textContent = 'YOUR KILLS';
    if (this.el.statLbl2) this.el.statLbl2.textContent = 'HEADSHOTS';
    if (this.el.statLbl3) this.el.statLbl3.textContent = 'ACCURACY';
    if (faction) this.el.statAllyLabel.textContent = `${faction.allyProfile.shortName.toUpperCase()} KILLS`;
    this.el.endKicker.textContent = won ? 'SECTOR SECURED' : 'SECTOR LOST';
    const isGerman = faction && faction.id === 'german';
    const winnerLabel =
      (won && !isGerman) || (!won && isGerman) ? 'U.S. FORCES VICTORY' : 'GERMAN EMPIRE VICTORY';
    this.el.endTitle.textContent = winnerLabel;
    this.el.endTitle.style.color = won ? 'var(--allies)' : 'var(--central)';
    this.el.endScore.textContent = `${alliesScore} — ${centralScore}`;
    this.el.statKills.textContent = String(stats.playerKills);
    this.el.statHeadshots.textContent = String(stats.headshots);
    const acc = stats.shotsFired > 0 ? Math.round((stats.shotsHit / stats.shotsFired) * 100) : 0;
    this.el.statAcc.textContent = `${acc}%`;
    this.el.statAllyKills.textContent = String(stats.allyKills);
    this.setScreen('ended');
  }

  showDefenseSummary(won, waveNum, totalWaves, stats, faction) {
    if (this.el.statLbl1) this.el.statLbl1.textContent = 'YOUR KILLS';
    if (this.el.statLbl2) this.el.statLbl2.textContent = 'HEADSHOTS';
    if (this.el.statLbl3) this.el.statLbl3.textContent = 'ACCURACY';
    if (faction) this.el.statAllyLabel.textContent = `${faction.allyProfile.shortName.toUpperCase()} KILLS`;
    this.el.endKicker.textContent = won ? 'ALL WAVES REPELLED' : 'TRENCH OVERRUN';
    this.el.endTitle.textContent = won
      ? `${faction.shortLabel} LINE HELD!`
      : `FALLEN ON WAVE ${waveNum}`;
    this.el.endTitle.style.color = won ? 'var(--allies)' : 'var(--central)';
    this.el.endScore.textContent = won
      ? `${totalWaves} / ${totalWaves} WAVES`
      : `WAVE ${waveNum} / ${totalWaves}`;
    this.el.statKills.textContent = String(stats.playerKills);
    this.el.statHeadshots.textContent = String(stats.headshots);
    const acc = stats.shotsFired > 0 ? Math.round((stats.shotsHit / stats.shotsFired) * 100) : 0;
    this.el.statAcc.textContent = `${acc}%`;
    this.el.statAllyKills.textContent = String(stats.allyKills);
    this.setScreen('ended');
  }

  showDdaySummary(won, role, stats, faction) {
    if (this.el.statLbl1) this.el.statLbl1.textContent = 'YOUR KILLS';
    if (this.el.statLbl2) this.el.statLbl2.textContent = 'HEADSHOTS';
    if (this.el.statLbl3) this.el.statLbl3.textContent = 'ACCURACY';
    this.el.statAllyLabel.textContent = 'SQUAD KILLS';
    this.el.endKicker.textContent = won
      ? role === 'attacker'
        ? 'ATLANTIC WALL BREACHED'
        : 'BEACHHEAD REPELLED'
      : 'FALLEN ON OMAHA BEACH';
    this.el.endTitle.textContent = won
      ? role === 'attacker'
        ? 'OMAHA BEACH SECURED!'
        : 'BUNKERS WN-62 HELD!'
      : `${faction.shortLabel} ASSAULT FAILED`;
    this.el.endTitle.style.color = won ? 'var(--allies)' : 'var(--central)';
    this.el.endScore.textContent = 'JUNE 6, 1944';
    this.el.statKills.textContent = String(stats.playerKills);
    this.el.statHeadshots.textContent = String(stats.headshots);
    const acc = stats.shotsFired > 0 ? Math.round((stats.shotsHit / stats.shotsFired) * 100) : 0;
    this.el.statAcc.textContent = `${acc}%`;
    this.el.statAllyKills.textContent = String(stats.allyKills);
    this.setScreen('ended');
  }

  update(dt, state) {
    const {
      player,
      weapons,
      ally,
      enemies,
      allyStatus,
      alliesScore,
      centralScore,
      roundNumber,
      grenadeDanger,
      throwableGrenade,
      interactPrompt,
      whistleCooldown,
      allyOverTheTop,
      trenchExpandedM,
      faction,
      smokingTimer,
      smokingDuration,
      scenario,
      defenseInfo,
      campaignInfo,
      ddayInfo,
    } = state;

    // Toggle 2v2 Scoreboard vs MG Wave Defense Bar vs Main Campaign Bar vs D-Day Beach Bar
    const isDefense = scenario === 'defense';
    const isCampaign = scenario === 'campaign';
    const isDday = scenario === 'dday';
    this.el.scoreboardBar.classList.toggle('hidden', isDefense || isCampaign || isDday);
    this.el.defenseBar.classList.toggle('hidden', !isDefense);
    this.el.campaignBar.classList.toggle('hidden', !isCampaign);
    if (this.el.ddayBar) this.el.ddayBar.classList.toggle('hidden', !isDday);
    this.el.proxChatPanel.classList.toggle('hidden', !isCampaign);
    this.el.allyCard.classList.toggle('hidden', isCampaign || isDday);

    if (this.trinketToastTimer > 0) {
      this.trinketToastTimer -= dt;
      if (this.trinketToastTimer <= 0) {
        this.el.trinketToast.classList.add('hidden');
      }
    }

    if (isCampaign && campaignInfo) {
      this.el.campLandmark.textContent = campaignInfo.landmark;
      this.el.campMinesNum.textContent = `${campaignInfo.minesDefused} / ${campaignInfo.minesTotal}`;
      this.el.campWatches.textContent = `${campaignInfo.watchesFound}/${campaignInfo.watchesTotal}`;
      this.el.campCigars.textContent = `${campaignInfo.cigarsFound}/${campaignInfo.cigarsTotal}`;
      this.el.campGold.textContent = `${campaignInfo.goldFound}/${campaignInfo.goldTotal}`;
      this.el.campValue.textContent = `HAUL: ${campaignInfo.totalGoldValue} ₣ • [J] SATCHEL`;

      // Update earshot indicator
      const ear = campaignInfo.inEarshot || [];
      this.el.proxEarshot.textContent =
        ear.length > 0
          ? `${ear.length} IN EARSHOT • ${ear.map((e) => `${e.name.toUpperCase()} ${e.dist}m`).join(', ')}`
          : 'ALONE IN THE MIST';

      // Render world-space projected floating speech bubbles!
      this.el.proxBubbles.innerHTML = campaignInfo.bubbles
        .map(
          (b) => `<div class="prox-bubble" style="left:${b.xPct.toFixed(1)}%;top:${b.yPct.toFixed(1)}%;opacity:${b.opacity.toFixed(2)};transform:translate(-50%,-100%) scale(${b.scale.toFixed(2)})">
            <div class="prox-bubble-head">${b.name.toUpperCase()}<span>${b.dist}m</span></div>
            <div>${b.text}</div>
          </div>`
        )
        .join('');

      // Render off-screen directional proximity voice pings!
      const leftPings = campaignInfo.edgePings.filter((p) => p.side === 'left');
      const rightPings = campaignInfo.edgePings.filter((p) => p.side === 'right');
      this.el.proxEdgeLeft.innerHTML = leftPings
        .map(
          (p) =>
            `<div class="prox-edge-ping" style="opacity:${p.opacity.toFixed(2)}">◀ <b>${p.name.toUpperCase()}</b> (${p.dist}m)<br/>"${p.text}"</div>`
        )
        .join('');
      this.el.proxEdgeRight.innerHTML = rightPings
        .map(
          (p) =>
            `<div class="prox-edge-ping" style="opacity:${p.opacity.toFixed(2)}"><b>${p.name.toUpperCase()}</b> (${p.dist}m) ▶<br/>"${p.text}"</div>`
        )
        .join('');

      // Re-render proximity chat feed only when new entries arrive
      const log = campaignInfo.chatLog || [];
      const latestId = log.length > 0 ? log[log.length - 1].id : -1;
      if (latestId !== this.lastRenderedChatId) {
        this.lastRenderedChatId = latestId;
        this.el.proxChatList.innerHTML = log
          .map(
            (m) => `<div class="prox-msg ${m.isPlayer ? 'is-player' : ''}" style="opacity:${Math.max(0.42, m.clarity).toFixed(2)}">
              <span class="pm-who">${m.sender}</span><span class="pm-dist">[${m.distLabel}]</span>: ${m.text}
            </div>`
          )
          .join('');
        this.el.proxChatList.scrollTop = this.el.proxChatList.scrollHeight;
      }

      if (this.el.hudKeyHints) {
        this.el.hudKeyHints.innerHTML =
          '<span><b>WASD</b> Walk</span><span><b>C</b> Crouch Steady</span><span><b>HOLD E</b> Defuse / Pick Up</span><span><b>V / H / T</b> Prox Chat</span><span><b>J</b> Satchel</span>';
      }
    } else {
      this.el.proxBubbles.innerHTML = '';
      this.el.proxEdgeLeft.innerHTML = '';
      this.el.proxEdgeRight.innerHTML = '';
      const targetHintMode = isDday && this.factionId === 'us' ? 'dday_us' : 'combat';
      if (this.el.hudKeyHints && this.el.hudKeyHints.dataset.mode !== targetHintMode) {
        this.el.hudKeyHints.dataset.mode = targetHintMode;
        this.el.hudKeyHints.innerHTML =
          targetHintMode === 'dday_us'
            ? '<span><b>WASD</b> Move</span><span><b>Space</b> Jump</span><span><b>C / Z</b> Crouch / Prone</span><span><b>1/2/3</b> Arms &amp; <b>Bazooka</b></span><span><b>G</b> Grenade</span><span><b>E</b> Bangalore / Bunker MG</span>'
            : '<span><b>WASD</b> Move</span><span><b>Space</b> Jump / Vault</span><span><b>C / Z</b> Crouch / Prone</span><span><b>1/2/3</b> Arms &amp; Shovel</span><span><b>G</b> Grenade</span><span><b>E</b> Toss Back / Smoke</span>';
      }
    }
    if (isCampaign && this.el.hudKeyHints) {
      this.el.hudKeyHints.dataset.mode = 'campaign';
    }

    if (isDday && ddayInfo && this.el.ddayObj) {
      this.el.ddayObj.textContent = ddayInfo.stageTitle;
      this.el.ddayRemaining.textContent = String(ddayInfo.hostilesLeft);
      this.el.ddayKills.textContent = `KILLS: ${ddayInfo.kills}`;
      this.el.ddaySquad.textContent = `SQUAD ALIVE: ${ddayInfo.squadAlive} / ${ddayInfo.squadTotal}`;
    } else if (isDefense && defenseInfo) {
      this.el.defWaveLabel.textContent = `WAVE ${defenseInfo.wave} / ${defenseInfo.totalWaves}`;
      this.el.defWaveTitle.textContent = defenseInfo.title;
      this.el.defRemaining.textContent = String(defenseInfo.remaining);
      this.el.defKillsLabel.textContent = `KILLS: ${defenseInfo.kills}`;
      this.el.defSideLabel.textContent = `${faction.label} • HOLD THE LINE`;
    } else if (!isCampaign && !isDday) {
      // Scoreboard & 2v2 alive indicators (works cleanly for both U.S. and German sides!)
      this.el.scoreAllies.textContent = String(alliesScore);
      this.el.scoreCentral.textContent = String(centralScore);
      this.el.roundLabel.textContent = `ROUND ${roundNumber}`;

      if (this.factionId === 'german') {
        this.el.pipUs0.classList.toggle('dead', !enemies[0].alive);
        this.el.pipUs1.classList.toggle('dead', !enemies[1].alive);
        this.el.pipDe0.classList.toggle('dead', !player.alive);
        this.el.pipDe1.classList.toggle('dead', !ally.alive);
      } else {
        this.el.pipUs0.classList.toggle('dead', !player.alive);
        this.el.pipUs1.classList.toggle('dead', !ally.alive);
        this.el.pipDe0.classList.toggle('dead', !enemies[0].alive);
        this.el.pipDe1.classList.toggle('dead', !enemies[1].alive);
      }
    }

    // Vignettes
    const lowHpPulse = player.alive && player.hp <= 35 ? 0.25 + Math.sin(performance.now() * 0.008) * 0.1 : 0;
    this.el.vignetteDamage.style.opacity = String(Math.min(1, Math.max(player.damageFlash * 0.85, lowHpPulse)));
    this.el.vignetteSuppression.style.opacity = String(
      Math.min(0.85, player.suppression * 0.72 + weapons.state.adsAmount * 0.18)
    );

    // Crosshair fades out during ADS or post-round free-walk (mounted HMG cannot be sighted so crosshair stays crisp!)
    const isSmg = weapons.state.current === 'smg';
    const isHmg = weapons.state.current === 'hmg';
    const chOpacity =
      player.alive && !player.freeRoam
        ? isHmg
          ? 0.92
          : Math.max(isSmg ? 0.22 : 0, 1 - weapons.state.adsAmount * 1.45)
        : 0;
    this.el.crosshair.style.opacity = String(chOpacity);
    const baseSpreadPx = isSmg ? 56 : isHmg ? 24 : 28;
    const bloomPx = (weapons.state.bloom || 0) * (isHmg ? 420 : 680);
    const chSize = baseSpreadPx + bloomPx + weapons.state.recoilKickZ * (isHmg ? 90 : 180) + (player.inCover ? 0 : 4);
    this.el.crosshair.style.width = `${chSize}px`;
    this.el.crosshair.style.height = `${chSize}px`;

    // Hitmarker timers
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) {
        this.el.hitmarker.classList.remove('active', 'headshot');
      }
    }
    if (this.headshotTimer > 0) {
      this.headshotTimer -= dt;
      if (this.headshotTimer <= 0) {
        this.el.headshotPopup.classList.remove('active');
      }
    }
    if (this.calloutTimer > 0) {
      this.calloutTimer -= dt;
      if (this.calloutTimer <= 0) {
        this.el.radioCallout.classList.remove('visible');
      }
    }

    // Grenade danger, contextual [E] / shovel prompt & spectator banner
    this.el.grenadeWarning.classList.toggle('hidden', !grenadeDanger || !player.alive);
    if (grenadeDanger && throwableGrenade) {
      this.el.grenadeWarning.textContent = `▲ GRENADE IN TRENCH (${throwableGrenade.grenade.fuse.toFixed(1)}s) — PRESS [E] TO THROW OUT! ▲`;
    } else if (grenadeDanger) {
      this.el.grenadeWarning.textContent = '▲ GRENADE IN TRENCH — MOVE OR PRESS [E] TO THROW OUT! ▲';
    }

    if (interactPrompt && player.alive) {
      this.el.interactPrompt.textContent = interactPrompt.text;
      this.el.interactPrompt.className = interactPrompt.style || '';
      this.el.interactPrompt.classList.remove('hidden');
    } else {
      this.el.interactPrompt.classList.add('hidden');
    }

    this.el.spectatorBanner.classList.toggle('hidden', player.alive || player.freeRoam || !ally.alive);

    // Player health
    this.el.hpValue.textContent = String(Math.ceil(player.hp));
    this.el.hpFill.style.width = `${player.hp}%`;
    this.el.hpFill.classList.toggle('low', player.hp <= 35);

    // Posture & cover indicator
    if (!player.alive) {
      this.el.postureBadge.textContent = 'KILLED IN ACTION';
      this.el.postureBadge.classList.add('exposed');
    } else if (player.freeRoam) {
      this.el.postureBadge.textContent = 'FREE WALK • EXPLORE BATTLEFIELD';
      this.el.postureBadge.classList.remove('exposed');
    } else if (isCampaign && campaignInfo) {
      if (campaignInfo.isDefusing) {
        this.el.postureBadge.textContent = 'DEFUSING MINE • HOLD STEADY';
        this.el.postureBadge.classList.add('exposed');
      } else if (player.crouchAmount > 0.5) {
        this.el.postureBadge.textContent = 'CROUCHED • STEADY MINE STEP';
        this.el.postureBadge.classList.remove('exposed');
      } else {
        this.el.postureBadge.textContent = 'PATROL WALKING • EXPLORE & LISTEN';
        this.el.postureBadge.classList.remove('exposed');
      }
    } else if (isDday && ddayInfo) {
      const pz = player.position.z;
      const inBunker = pz <= -24.5 && Math.abs(Math.abs(player.position.x) - 13) <= 3.7;
      if (player.mountedMg) {
        this.el.postureBadge.textContent = 'BUNKER MG-42 • [E] DISMOUNT • [C] COVER';
        this.el.postureBadge.classList.add('exposed');
      } else if (pz > 37.5) {
        this.el.postureBadge.textContent = ddayInfo.rampOpen ? 'HIGGINS BOAT • RAMP DOWN!' : 'HIGGINS LCVP • BRACE FOR LANDING';
        this.el.postureBadge.classList.remove('exposed');
      } else if (inBunker) {
        this.el.postureBadge.textContent = 'ATLANTIC WALL • CONCRETE BUNKER';
        this.el.postureBadge.classList.remove('exposed');
      } else if (pz < -2.0) {
        this.el.postureBadge.textContent = player.crouchAmount > 0.5 ? 'NORMANDY BLUFFS • CROUCHED' : 'NORMANDY BLUFFS • ASSAULT!';
        this.el.postureBadge.classList.toggle('exposed', player.crouchAmount <= 0.5);
      } else if (pz <= 3.2) {
        this.el.postureBadge.textContent = 'CONCRETE SEAWALL • SHINGLE COVER';
        this.el.postureBadge.classList.remove('exposed');
      } else {
        this.el.postureBadge.textContent =
          player.proneAmount > 0.5
            ? 'OMAHA BEACH • PRONE IN SAND'
            : player.crouchAmount > 0.5
              ? 'OMAHA BEACH • CROUCHED'
              : 'OMAHA BEACH • UNDER MG FIRE!';
        this.el.postureBadge.classList.toggle('exposed', player.proneAmount <= 0.5 && player.crouchAmount <= 0.5);
      }
    } else if (player.mountedMg) {
      this.el.postureBadge.textContent = 'MOUNTED MG • [E] DISMOUNT • [C] COVER';
      this.el.postureBadge.classList.add('exposed');
    } else if (player.underSapRoof) {
      this.el.postureBadge.textContent = 'FORWARD SAP • UNDERGROUND';
      this.el.postureBadge.classList.remove('exposed');
    } else if (player.inTunnel) {
      if (player.onFiringStep) {
        this.el.postureBadge.textContent = player.inCover ? 'MID-FIELD SAP • IN COVER' : 'MID-FIELD SAP • FIRING STEP';
        this.el.postureBadge.classList.toggle('exposed', !player.inCover);
      } else {
        this.el.postureBadge.textContent = 'MID-FIELD SAP • FOXHOLE';
        this.el.postureBadge.classList.remove('exposed');
      }
    } else if (player.inEnemyTrench) {
      this.el.postureBadge.textContent = player.proneAmount > 0.5 ? 'ENEMY TRENCH • PRONE' : 'ENEMY TRENCH • BEHIND LINES!';
      this.el.postureBadge.classList.add('exposed');
    } else if (!player.isGrounded) {
      this.el.postureBadge.textContent = player.inNoMansLand ? 'NO MAN\'S LAND • JUMPING' : 'JUMPING • EXPOSED';
      this.el.postureBadge.classList.add('exposed');
    } else if (player.proneAmount > 0.5) {
      if (player.inCraterCover) {
        this.el.postureBadge.textContent = 'PRONE • CRATER COVER';
        this.el.postureBadge.classList.remove('exposed');
      } else if (player.inNoMansLand) {
        this.el.postureBadge.textContent = 'PRONE • NO MAN\'S LAND';
        this.el.postureBadge.classList.add('exposed');
      } else {
        this.el.postureBadge.textContent = 'PRONE • IN COVER';
        this.el.postureBadge.classList.remove('exposed');
      }
    } else if (player.inNoMansLand) {
      this.el.postureBadge.textContent = player.crouchAmount > 0.5 ? 'NO MAN\'S LAND • CROUCHED' : 'NO MAN\'S LAND • EXPOSED!';
      this.el.postureBadge.classList.add('exposed');
    } else if (player.crouchAmount > 0.5) {
      this.el.postureBadge.textContent = 'CROUCHED • IN COVER';
      this.el.postureBadge.classList.remove('exposed');
    } else if (player.onFiringStep) {
      if (player.inCover) {
        this.el.postureBadge.textContent = 'FIRING STEP • SANDBAG COVER';
        this.el.postureBadge.classList.remove('exposed');
      } else {
        this.el.postureBadge.textContent = 'FIRING STEP • EXPOSED';
        this.el.postureBadge.classList.add('exposed');
      }
    } else {
      this.el.postureBadge.textContent = 'TRENCH FLOOR • IN COVER';
      this.el.postureBadge.classList.remove('exposed');
    }

    // Teammate card (Cpl. Davies)
    this.el.allyCard.classList.toggle('dead', !ally.alive);
    const allyPct = Math.ceil((ally.hp / ally.maxHp) * 100);
    this.el.allyHp.textContent = ally.alive ? `${allyPct}%` : 'KIA';
    this.el.allyState.textContent = allyStatus;

    // Weapon & ammo display (or Entrenching Shovel status!)
    const spec = weapons.getSpec();
    this.el.weaponName.textContent = weapons.getDisplayWeaponName(player.mountedMg);

    // Heavy Machine Gun Barrel Heat Gauge
    const showHeat = spec.id === 'hmg';
    this.el.heatWrap.classList.toggle('hidden', !showHeat);
    if (showHeat) {
      const heatPct = Math.round((weapons.state.hmgHeat || 0) * 100);
      this.el.heatFill.style.width = `${heatPct}%`;
      this.el.heatPct.textContent = `${heatPct}%`;
      this.el.heatLabel.textContent = weapons.state.hmgOverheated ? 'OVERHEATED — COOLING!' : 'BARREL HEAT';
      this.el.heatWrap.classList.toggle('overheated', weapons.state.hmgOverheated);
    }

    if (spec.isTool) {
      if (spec.id === 'sapper') {
        this.el.ammoMag.textContent = 'KIT';
        this.el.ammoRes.textContent = campaignInfo
          ? `${campaignInfo.trinketsCollected}/${campaignInfo.trinketsTotal}`
          : 'EXPLORE';
      } else {
        this.el.ammoMag.textContent = 'DIG';
        this.el.ammoRes.textContent = trenchExpandedM > 0 ? `+${trenchExpandedM}m` : 'TOOL';
      }
      if (this.lastRenderedMagSize !== -99) {
        this.lastRenderedMagSize = -99;
        this.lastRenderedAmmo = -99;
        this.el.bulletPips.innerHTML = '';
      }
    } else {
      const mag = weapons.getAmmo();
      const res = weapons.getReserve();
      this.el.ammoMag.textContent = String(mag);
      this.el.ammoRes.textContent = String(res);

      if (this.lastRenderedMagSize !== spec.magSize || this.lastRenderedAmmo !== mag) {
        this.lastRenderedMagSize = spec.magSize;
        this.lastRenderedAmmo = mag;
        this.el.bulletPips.innerHTML = '';
        if (spec.magSize > 12) {
          const isHmg = spec.id === 'hmg';
          const pipCount = isHmg ? 20 : 16;
          const litCount = Math.ceil((mag / spec.magSize) * pipCount);
          for (let i = 0; i < pipCount; i++) {
            const pip = document.createElement('span');
            pip.className = `bullet-pip ${isHmg ? 'hmg-pip' : 'smg-pip'}` + (i >= litCount ? ' spent' : '');
            this.el.bulletPips.appendChild(pip);
          }
        } else {
          for (let i = 0; i < spec.magSize; i++) {
            const pip = document.createElement('span');
            pip.className = 'bullet-pip' + (i >= mag ? ' spent' : '');
            this.el.bulletPips.appendChild(pip);
          }
        }
      }
    }

    // Grenade & whistle pills
    const gLabel = faction ? faction.grenadeLabel : 'MILLS BOMB';
    if (isCampaign) {
      this.el.grenadePill.textContent = '[J] SAPPER SATCHEL';
      this.el.grenadePill.classList.remove('empty');
      this.el.whistlePill.textContent = '[V] PROX HAIL • [T] TALK';
      this.el.whistlePill.classList.remove('empty');
    } else {
      this.el.grenadePill.textContent = `[G] ${gLabel} ×${weapons.state.grenades}`;
      this.el.grenadePill.classList.toggle('empty', weapons.state.grenades <= 0);
      if (isDefense) {
        this.el.whistlePill.textContent = 'HEAVY MG DEFENSE';
        this.el.whistlePill.classList.remove('empty');
      } else if (!ally.alive) {
        this.el.whistlePill.textContent = '[V] WHISTLE';
        this.el.whistlePill.classList.toggle('empty', whistleCooldown > 0 || !ally.alive);
      } else if (allyOverTheTop) {
        this.el.whistlePill.textContent = '★ OVER THE TOP! ★';
        this.el.whistlePill.classList.toggle('empty', whistleCooldown > 0 || !ally.alive);
      } else if (whistleCooldown > 0) {
        this.el.whistlePill.textContent = `[V] WHISTLE (${Math.ceil(whistleCooldown)}s)`;
        this.el.whistlePill.classList.toggle('empty', whistleCooldown > 0 || !ally.alive);
      } else {
        this.el.whistlePill.textContent = '[V] OVER THE TOP';
        this.el.whistlePill.classList.toggle('empty', whistleCooldown > 0 || !ally.alive);
      }
    }

    // Slow Mine Defusal, Reload, or 10-second Cigarette Smoking progress bar
    if (isCampaign && campaignInfo && campaignInfo.defuseProgress > 0 && player.alive) {
      this.el.reloadWrap.classList.remove('hidden');
      const pct = Math.round(campaignInfo.defuseProgress * 100);
      this.el.reloadLabel.textContent = campaignInfo.isDefusing
        ? `SLOWLY DEFUSING MINE... ${pct}%`
        : `MINE FUSE UNWOUND... ${pct}%`;
      this.el.reloadFill.style.width = `${pct}%`;
    } else if (smokingTimer > 0 && player.alive) {
      this.el.reloadWrap.classList.remove('hidden');
      const cigName = faction ? faction.cigName.toUpperCase() : 'CIGARETTE';
      this.el.reloadLabel.textContent = `SMOKING ${cigName}... ${smokingTimer.toFixed(1)}s`;
      const pct = Math.min(100, Math.max(0, (1 - smokingTimer / smokingDuration) * 100));
      this.el.reloadFill.style.width = `${pct}%`;
    } else if (weapons.state.reloading && player.alive) {
      this.el.reloadWrap.classList.remove('hidden');
      this.el.reloadLabel.textContent = 'RELOADING...';
      const pct = Math.min(100, Math.max(0, (1 - weapons.state.reloadTimer / weapons.state.reloadDuration) * 100));
      this.el.reloadFill.style.width = `${pct}%`;
    } else {
      this.el.reloadWrap.classList.add('hidden');
    }
  }
}
