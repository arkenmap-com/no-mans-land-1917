import * as THREE from 'three';
import Peer from 'peerjs';
import { Soldier } from './soldier.js';
import { getCampaignHeight } from './campaign.js';

// Real Multiplayer Co-Op + Live 3D Spatial WebRTC Microphone Proximity Voice Chat!
// Works zero-backend directly on GitHub Pages HTTPS via PeerJS + Web Audio HRTF PannerNode.

const ROOM_PREFIX = 'nml1917-';

export class ProximityMultiplayer {
  constructor(scene, textures, sound, callbacks = {}) {
    this.scene = scene;
    this.textures = textures;
    this.sound = sound;
    this.callbacks = callbacks;

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.peer = null;
    this.roomCode = '';
    this.isHost = false;
    this.connected = false;
    this.playerName = 'Walker';
    this.factionId = 'us';

    // Map<peerId, RemotePeerState>
    this.remotes = new Map();
    this.localStream = null;
    this.micEnabled = false;
    this.micMuted = false;
    this.syncTimer = 0;

    this.statusText = 'SOLO PATROL (AI SQUAD)';
  }

  _genRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 4; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  async hostRoom(playerName = 'Scout', factionId = 'us') {
    this.disconnect();
    this.playerName = (playerName || 'Scout').trim().slice(0, 16) || 'Scout';
    this.factionId = factionId;
    this.isHost = true;
    this.roomCode = this._genRoomCode();
    this.statusText = `OPENING ROOM ${this.roomCode}...`;
    this._emitStatus();

    return this._initPeer(`${ROOM_PREFIX}${this.roomCode}`);
  }

  async joinRoom(rawCode, playerName = 'Scout', factionId = 'us') {
    const clean = (rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (!clean) {
      this.statusText = 'ENTER A 4-CHAR ROOM CODE';
      this._emitStatus();
      return false;
    }
    this.disconnect();
    this.playerName = (playerName || 'Scout').trim().slice(0, 16) || 'Scout';
    this.factionId = factionId;
    this.isHost = false;
    this.roomCode = clean;
    this.statusText = `JOINING ROOM ${clean}...`;
    this._emitStatus();

    const ok = await this._initPeer();
    if (!ok) return false;

    const hostPeerId = `${ROOM_PREFIX}${clean}`;
    this._connectDataTo(hostPeerId);
    return true;
  }

  _initPeer(customId = undefined) {
    return new Promise((resolve) => {
      let settled = false;
      try {
        this.peer = customId ? new Peer(customId) : new Peer();
      } catch (err) {
        this.statusText = 'CO-OP UNAVAILABLE OFFLINE';
        this._emitStatus();
        resolve(false);
        return;
      }

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.statusText = 'SIGNALING TIMEOUT — TRY AGAIN';
          this._emitStatus();
          resolve(false);
        }
      }, 9000);

      this.peer.on('open', () => {
        clearTimeout(timeout);
        this.connected = true;
        this.statusText = this.isHost
          ? `HOSTING ROOM ${this.roomCode} • SHARE CODE`
          : `CONNECTED TO ROOM ${this.roomCode}`;
        this._emitStatus();
        if (!settled) {
          settled = true;
          resolve(true);
        }
      });

      this.peer.on('connection', (conn) => {
        this._setupDataConn(conn);
      });

      this.peer.on('call', (call) => {
        call.answer(this.localStream || undefined);
        this._attachRemoteVoiceCall(call);
      });

      this.peer.on('error', (err) => {
        clearTimeout(timeout);
        const msg =
          err?.type === 'unavailable-id'
            ? 'ROOM CODE TAKEN — TRY AGAIN'
            : err?.type === 'peer-unavailable'
              ? `ROOM ${this.roomCode} NOT FOUND`
              : 'CO-OP CONNECTION ERROR';
        this.statusText = msg;
        this._emitStatus();
        if (!settled) {
          settled = true;
          resolve(false);
        }
      });
    });
  }

  _connectDataTo(remoteId) {
    if (!this.peer || !remoteId || remoteId === this.peer.id || this.remotes.has(remoteId)) return;
    const conn = this.peer.connect(remoteId, { reliable: true });
    this._setupDataConn(conn);
  }

  _setupDataConn(conn) {
    const id = conn.peer;
    let entry = this.remotes.get(id);
    if (!entry) {
      entry = this._createRemoteEntry(id);
      this.remotes.set(id, entry);
    }
    entry.conn = conn;

    conn.on('open', () => {
      // Introduce ourselves!
      conn.send({
        type: 'hello',
        name: this.playerName,
        factionId: this.factionId,
        peers: this.isHost ? Array.from(this.remotes.keys()) : [],
      });

      // If our mic is already live, immediately start 3D spatial voice call to this peer!
      if (this.localStream && this.peer) {
        const call = this.peer.call(id, this.localStream);
        if (call) this._attachRemoteVoiceCall(call);
      }
      this._emitStatus();
    });

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      this._handlePeerMessage(id, msg);
    });

    conn.on('close', () => {
      this._removeRemote(id);
    });
  }

  _createRemoteEntry(id) {
    const isGerman = this.factionId === 'german';
    const soldier = new Soldier(
      this.group,
      {
        id: `remote_${id}`,
        name: 'Friend',
        shortName: 'Friend',
        team: isGerman ? 'central' : 'allies',
        helmet: isGerman ? 'stahlhelm' : 'brodie',
        isFriendly: true,
      },
      this.textures
    );
    const sy = getCampaignHeight(0, 22);
    soldier.reset(0, 22);
    soldier.crouchAmount = 0;
    soldier.aimAmount = 0;
    soldier.position.set(0, sy, 22);
    soldier.customFloorY = sy;
    soldier.setHitboxesEnabled(false);

    return {
      id,
      name: 'Friend',
      conn: null,
      call: null,
      soldier,
      targetPos: new THREE.Vector3(0, sy, 22),
      targetYaw: 0,
      targetCrouch: 0,
      panner: null,
      analyser: null,
      audioEl: null,
      speakingLevel: 0,
      bubbleText: '',
      bubbleTimer: 0,
    };
  }

  _handlePeerMessage(id, msg) {
    const entry = this.remotes.get(id);
    if (!entry) return;

    if (msg.type === 'hello') {
      entry.name = (msg.name || 'Friend').slice(0, 16);
      entry.soldier.name = entry.name;
      entry.soldier.shortName = entry.name;
      // Full-mesh connect to other peers already in the host's room
      if (Array.isArray(msg.peers)) {
        for (const otherId of msg.peers) {
          if (otherId && otherId !== this.peer?.id && !this.remotes.has(otherId)) {
            this._connectDataTo(otherId);
          }
        }
      }
      if (this.callbacks.onPeerJoined) this.callbacks.onPeerJoined(entry.name);
      this._emitStatus();
    } else if (msg.type === 'state') {
      entry.targetPos.set(msg.x || 0, msg.y || 0, msg.z || 22);
      entry.targetYaw = msg.yaw || 0;
      entry.targetCrouch = msg.crouch || 0;
    } else if (msg.type === 'chat') {
      entry.bubbleText = String(msg.text || '').slice(0, 96);
      entry.bubbleTimer = 5.5;
      if (this.callbacks.onRemoteChat) {
        this.callbacks.onRemoteChat(entry.name, entry.bubbleText, entry.soldier.position);
      }
    } else if (msg.type === 'mine_defused') {
      if (this.callbacks.onRemoteMineDefused) {
        this.callbacks.onRemoteMineDefused(msg.mineId, entry.name);
      }
    } else if (msg.type === 'trinket_collected') {
      if (this.callbacks.onRemoteTrinket) {
        this.callbacks.onRemoteTrinket(msg.trinketId, entry.name);
      }
    }
  }

  // Toggle live microphone for TRUE 3D spatialized WebRTC proximity voice chat!
  async toggleMicrophone() {
    if (!this.micEnabled) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this.statusText = 'MICROPHONE NOT SUPPORTED HERE';
        this._emitStatus();
        return false;
      }
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        this.micEnabled = true;
        this.micMuted = false;

        // Call every currently connected peer with our live mic stream
        if (this.peer) {
          for (const [remoteId] of this.remotes) {
            const call = this.peer.call(remoteId, this.localStream);
            if (call) this._attachRemoteVoiceCall(call);
          }
        }
        this._emitStatus();
        return true;
      } catch {
        this.statusText = 'MIC PERMISSION DENIED';
        this._emitStatus();
        return false;
      }
    } else {
      this.micMuted = !this.micMuted;
      if (this.localStream) {
        for (const t of this.localStream.getAudioTracks()) {
          t.enabled = !this.micMuted;
        }
      }
      this._emitStatus();
      return !this.micMuted;
    }
  }

  _attachRemoteVoiceCall(call) {
    const id = call.peer;
    let entry = this.remotes.get(id);
    if (!entry) {
      entry = this._createRemoteEntry(id);
      this.remotes.set(id, entry);
    }
    entry.call = call;

    call.on('stream', (remoteStream) => {
      const ctx = this.sound.ensureContext();
      if (!ctx) return;

      // Chrome/WebKit requires an off-DOM muted Audio element to kick WebRTC MediaStream playback
      const el = new Audio();
      el.srcObject = remoteStream;
      el.muted = true;
      el.play().catch(() => {});
      entry.audioEl = el;

      // Route friend's live voice through a true HRTF 3D Spatial PannerNode!
      const src = ctx.createMediaStreamSource(remoteStream);
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 3.5;
      panner.maxDistance = 38;
      panner.rolloffFactor = 1.4;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;

      src.connect(analyser);
      analyser.connect(panner);
      panner.connect(ctx.destination);

      entry.panner = panner;
      entry.analyser = analyser;
    });
  }

  broadcastChat(text) {
    this._broadcast({ type: 'chat', text });
  }

  broadcastMineDefused(mineId) {
    this._broadcast({ type: 'mine_defused', mineId });
  }

  broadcastTrinketCollected(trinketId) {
    this._broadcast({ type: 'trinket_collected', trinketId });
  }

  _broadcast(payload) {
    for (const entry of this.remotes.values()) {
      if (entry.conn && entry.conn.open) {
        try {
          entry.conn.send(payload);
        } catch {
          // ignore transient channel write error
        }
      }
    }
  }

  _removeRemote(id) {
    const entry = this.remotes.get(id);
    if (!entry) return;
    if (entry.soldier) entry.soldier.dispose();
    if (entry.audioEl) {
      entry.audioEl.pause();
      entry.audioEl.srcObject = null;
    }
    if (entry.panner) {
      try {
        entry.panner.disconnect();
      } catch {}
    }
    this.remotes.delete(id);
    this._emitStatus();
  }

  disconnect() {
    for (const id of Array.from(this.remotes.keys())) {
      this._removeRemote(id);
    }
    if (this.localStream) {
      for (const t of this.localStream.getTracks()) t.stop();
      this.localStream = null;
    }
    this.micEnabled = false;
    this.micMuted = false;
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {}
      this.peer = null;
    }
    this.connected = false;
    this.roomCode = '';
    this.isHost = false;
    this.statusText = 'SOLO PATROL (AI SQUAD)';
    this._emitStatus();
  }

  getShareUrl() {
    if (!this.roomCode) return '';
    const u = new URL(window.location.href);
    u.searchParams.set('room', this.roomCode);
    return u.toString();
  }

  _emitStatus() {
    if (this.callbacks.onStatusChange) {
      this.callbacks.onStatusChange({
        connected: this.connected,
        roomCode: this.roomCode,
        peerCount: this.remotes.size,
        micEnabled: this.micEnabled,
        micMuted: this.micMuted,
        statusText: this.statusText,
      });
    }
  }

  // Update AudioListener 3D orientation + remote friends' smooth walking avatars + spatial voice bubbles!
  update(dt, player, camera) {
    const ctx = this.sound.ctx;
    if (ctx && ctx.listener && this.remotes.size > 0) {
      const l = ctx.listener;
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      if (l.positionX) {
        l.positionX.value = camera.position.x;
        l.positionY.value = camera.position.y;
        l.positionZ.value = camera.position.z;
        l.forwardX.value = fwd.x;
        l.forwardY.value = fwd.y;
        l.forwardZ.value = fwd.z;
        l.upX.value = up.x;
        l.upY.value = up.y;
        l.upZ.value = up.z;
      }
    }

    // Send local player position at ~18 Hz
    if (this.connected && this.remotes.size > 0) {
      this.syncTimer -= dt;
      if (this.syncTimer <= 0) {
        this.syncTimer = 0.055;
        this._broadcast({
          type: 'state',
          x: Number(player.position.x.toFixed(2)),
          y: Number(player.feetY.toFixed(2)),
          z: Number(player.position.z.toFixed(2)),
          yaw: Number(player.yaw.toFixed(3)),
          crouch: Number(player.crouchAmount.toFixed(2)),
        });
      }
    }

    const remoteBubbles = [];
    const remoteEarshot = [];
    const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const freqBuf = new Uint8Array(64);

    for (const entry of this.remotes.values()) {
      const s = entry.soldier;
      const prevX = s.position.x;
      const prevZ = s.position.z;
      s.position.lerp(entry.targetPos, Math.min(1, dt * 11));
      s.customFloorY = entry.targetPos.y;
      s.facingYaw = entry.targetYaw;
      s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, entry.targetCrouch, Math.min(1, dt * 10));
      const moveSpeed = Math.hypot(s.position.x - prevX, s.position.z - prevZ) / Math.max(0.001, dt);
      s.updatePose(dt, Math.min(4, moveSpeed), moveSpeed > 0.15);

      // Update spatial 3D PannerNode position right at the friend's head!
      if (entry.panner) {
        if (entry.panner.positionX) {
          entry.panner.positionX.value = s.position.x;
          entry.panner.positionY.value = s.position.y + 1.6;
          entry.panner.positionZ.value = s.position.z;
        }
      }

      // Measure live remote mic voice energy
      let talking = false;
      if (entry.analyser) {
        entry.analyser.getByteFrequencyData(freqBuf);
        let sum = 0;
        for (let i = 0; i < 32; i++) sum += freqBuf[i];
        entry.speakingLevel = sum / (32 * 255);
        talking = entry.speakingLevel > 0.06;
      }

      const dist = Math.hypot(s.position.x - player.position.x, s.position.z - player.position.z);
      if (dist <= 36) {
        remoteEarshot.push({
          name: `${entry.name}${talking ? ' 🔊' : ''}`,
          dist: Math.round(dist),
        });
      }

      if (entry.bubbleTimer > 0) entry.bubbleTimer = Math.max(0, entry.bubbleTimer - dt);

      const headPos = s.getHeadWorldPos().add(new THREE.Vector3(0, 0.56, 0));
      const toHead = new THREE.Vector3().subVectors(headPos, camera.position);
      if (toHead.dot(camForward) > 0.1 && dist < 38) {
        const proj = headPos.clone().project(camera);
        if (proj.x >= -0.95 && proj.x <= 0.95 && proj.y >= -0.88 && proj.y <= 0.92) {
          const text = entry.bubbleTimer > 0 ? entry.bubbleText : talking ? '🔊 Speaking...' : '';
          remoteBubbles.push({
            id: entry.id,
            name: `${entry.name} (CO-OP)`,
            text: text || 'Walking nearby',
            dist: Math.round(dist),
            xPct: (proj.x * 0.5 + 0.5) * 100,
            yPct: (-proj.y * 0.5 + 0.5) * 100,
            opacity: THREE.MathUtils.clamp(1 - dist / 38, 0.25, 1.0),
            scale: THREE.MathUtils.clamp(1.05 - dist * 0.013, 0.72, 1.05),
          });
        }
      }
    }

    return { remoteBubbles, remoteEarshot };
  }
}
