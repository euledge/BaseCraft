import type { SpritePreset } from '../assets/sprites'

export function buildGameApiScript(spritePresets: readonly SpritePreset[]): string {
  const data = JSON.stringify(
    spritePresets.map(({ id, dataUri, fallbackEmoji }) => [id, { dataUri, fallbackEmoji }]),
  ).replaceAll('<', '\\u003c')
  return String.raw`(() => {
    const deviceBridge = window.__bcDeviceBridge
    try { delete window.__bcDeviceBridge } catch {}
    const presets = new Map(${data})
    const items = new Map()
    const number = v => Number.isFinite(+v) ? +v : 0
    const diameter = v => Math.min(4096, Math.max(1, number(v)))
    function label(value, x, y, size = 20, centered = false) {
      push()
      textAlign(centered ? CENTER : LEFT, CENTER)
      textSize(size)
      window.stroke?.(255)
      window.strokeWeight?.(Math.max(3,size*0.18))
      window.strokeJoin?.(window.ROUND)
      fill(20)
      text(value, x, y)
      pop()
    }
    const ui = []
    function flushUI() {
      for (const args of ui.splice(0)) label(...args)
    }
    function queueLabel(...args) {
      if (!ui.length) queueMicrotask(flushUI)
      ui.push(args)
    }
    function look(appearance) {
      const id = appearance?.kind === 'preset' ? appearance.presetId : appearance
      const preset = presets.get(id)
      if (preset && !preset.image) {
        preset.image = new Image()
        preset.image.src = preset.dataUri
      }
      return {appearance, preset, fallback:String(preset?.fallbackEmoji ?? appearance?.text ?? id ?? '？')}
    }
    const dimension = v => Number.isFinite(v) && v > 0 ? v : 400
    const W = () => dimension(window.width)
    const H = () => dimension(window.height)
    const clamp = (v, low, high) => Math.max(low, Math.min(high, v))
    function constrainSprite(s, bounce) {
      if (!s) return
      const r = s.size / 2
      function axis(pos, velocity, limit) {
        if (2*r >= limit) {
          s[pos] = limit / 2
          return
        }
        s[pos] = clamp(s[pos], r, limit-r)
        if (!bounce) return
        if ((s[pos] === r && s[velocity] < 0) ||
            (s[pos] === limit-r && s[velocity] > 0)) s[velocity] *= -1
      }
      axis('x', 'vx', W())
      axis('y', 'vy', H())
    }
    const sprites = {
      create(name, appearance = 'cat', x = 0, y = 0, size = 40) {
        if (typeof appearance === 'number') {
          [appearance, x, y] = [typeof y === 'string' || typeof y === 'object' ? y : 'cat', appearance, x]
        }
        if (items.size >= 200 && !items.has(name)) throw new RangeError('キャラは200体までです')
        items.set(name, {name, x:number(x), y:number(y), size:diameter(size),
          vx:0, vy:0, ...look(appearance)})
      },
      setAppearance(name, appearance) {
        const s = items.get(name)
        if (s) Object.assign(s, look(appearance))
      },
      getPos(name, axis) {
        const s = items.get(name)
        return s ? (axis === 'x' ? s.x : s.y) : 0
      },
      setVelocity(name, vx, vy) {
        const s = items.get(name)
        if (s) { s.vx = number(vx); s.vy = number(vy) }
      },
      updateAll() {
        for (const s of items.values()) { s.x += s.vx; s.y += s.vy }
      },
      clampEdge(name) { constrainSprite(items.get(name), false) },
      bounceEdge(name) { constrainSprite(items.get(name), true) },
      move(name, dx, dy) {
        const s = items.get(name)
        if (s) { s.x += number(dx); s.y += number(dy) }
      },
      setPos(name, x, y) {
        const s = items.get(name)
        if (s) { s.x = number(x); s.y = number(y) }
      },
      getSize: name => items.get(name)?.size ?? 0,
      setSize(name, size) {
        const s = items.get(name)
        if (s) s.size = diameter(size)
      },
      get: name => items.get(name),
      remove: name => items.delete(name),
      reset: () => items.clear(),
      overlaps(a, b) {
        const p = items.get(a), q = items.get(b)
        return !!p && !!q && Math.hypot(p.x-q.x, p.y-q.y) <= (p.size+q.size)/2
      },
      drawAll() {
        for (const {x,y,size,preset,fallback} of items.values()) {
          const img = preset?.image
          if (img?.complete && img.naturalWidth) drawingContext.drawImage(img,x-size/2,y-size/2,size,size)
          else label(fallback,x,y,size,true)
        }
        flushUI()
      }
    }
    const distance = (x,y,u,v) => Math.hypot(u-x,v-y)
    function normalize(key) {
      if (key === ' ' || key === 'Spacebar') return 'Space'
      return /^[a-z]$/i.test(key) ? key.toLowerCase() : key
    }
    const held = new Set(), pressed = new Set()
    const keys = new Map(), pointers = new Set()
    let px = 0, py = 0, active = null
    const virtual = new Map()
    function isHeld(key) {
      if (held.has(key)) return true
      for (const source of virtual.values()) if (source.has(key)) return true
      return false
    }
    function firePressed(key) {
      pressed.add(key)
      for (const handler of keys.get(key) ?? []) handler(key)
      for (const handler of keys.get('any') ?? []) handler(key)
    }
    function clearState() {
      held.clear()
      virtual.clear()
      pressed.clear()
      active = null
    }
    const input = {
      down: key => isHeld(normalize(key)),
      setVirtualKey(key, isDown, sourceId) {
        key = normalize(key)
        const source = virtual.get(sourceId)
        if (!isDown) {
          if (source?.delete(key) && !source.size) virtual.delete(sourceId)
          return
        }
        const wasDown = isHeld(key)
        if (source) source.add(key)
        else virtual.set(sourceId, new Set([key]))
        if (!wasDown) firePressed(key)
      },
      pressed: key => pressed.has(normalize(key)),
      onKeyPressed(key, handler) {
        key = normalize(key)
        if (!keys.has(key)) keys.set(key, new Set())
        keys.get(key).add(handler)
      },
      pointerX: () => px,
      pointerY: () => py,
      pointerDown: () => active !== null,
      onPointerPressed(handler) { pointers.add(handler) },
      endFrame() { flushUI(); pressed.clear() },
      reset() {
        clearState()
        keys.clear()
        pointers.clear()
        px = py = 0
      }
    }
    function keyboard(e) {
      const key = normalize(e.key)
      if (e.type === 'keyup') held.delete(key)
      if (e.target?.closest?.('input,textarea,select,button,[contenteditable]') ||
          e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return
      if (key === 'Space' || /^Arrow(Left|Right|Up|Down)$/.test(key)) e.preventDefault()
      if (e.type === 'keyup' || e.repeat || held.has(key)) return
      const wasDown = isHeld(key)
      held.add(key)
      if (!wasDown) firePressed(key)
    }
    window.addEventListener('keydown', keyboard)
    window.addEventListener('keyup', keyboard)
    window.addEventListener('blur', clearState)
    function pointer(e) {
      if (e.target?.closest?.('[data-bc-touchpad]')) return
      const id = e.pointerId ?? 0
      if (active !== null && active !== id) return
      if (e.type === 'pointercancel') { active = null; return }
      const canvas = window.document.querySelector('canvas')
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      if (e.type === 'pointerup') active = null
      if (!rect.width || !rect.height) return
      px = clamp((e.clientX-rect.left)/rect.width, 0, 1) * W()
      py = clamp((e.clientY-rect.top)/rect.height, 0, 1) * H()
      if (e.type !== 'pointerdown' || active !== null || e.target !== canvas) return
      active = id
      if (canvas.setPointerCapture && e.pointerId !== undefined) canvas.setPointerCapture(id)
      for (const handler of pointers) handler(px, py)
    }
    for (const type of ['pointerdown','pointermove','pointerup','pointercancel'])
      window.addEventListener(type, pointer)
    let points = 0, started, duration = 0
    const elapsed = () => started === undefined ? 0 : Math.min(duration,(performance.now()-started)/1000)
    const remaining = () => Math.ceil(duration-elapsed())
    // Each sequence uses one voice. The audio clock schedules notes and rests.
    let context, resuming
    const voices = new Set()
    const effects = new Map([
      ['jump', ['triangle', [[250,.18,850]]]],
      ['coin', ['sine', [[990,.08],[1320,.18]]]],
      ['hit', ['sawtooth', [[150,.12,35]]]],
      ['gameover', ['triangle', [[392,.2],[294,.2],[196,.5,98]]]],
      ['clear', ['sine', [[523,.1],[659,.1],[784,.1],[1047,.3]]]],
      ['click', ['square', [[700,.035,300]]]]
    ])
    function sequence(wave, notes, volume) {
      const level = clamp(number(volume),0,100) / 200
      if (!level || !notes.length || voices.size >= 8) return
      let osc
      try {
        const Audio = window.AudioContext ?? window.webkitAudioContext
        if (!Audio) return
        context ??= new Audio()
        if (context.state === 'suspended') {
          if (resuming) return
          const audio = context
          resuming = audio.resume()?.then(() => {
            if (context !== audio) return
            resuming = undefined
            if (audio.state === 'running') sequence(wave, notes, volume)
          }).catch(() => {
            if (context === audio) resuming = undefined
          })
          return
        }
        osc = context.createOscillator()
        const envelope = context.createGain()
        osc.type = wave
        osc.connect(envelope)
        envelope.connect(context.destination)
        const start = context.currentTime
        let t = start
        envelope.gain.setValueAtTime(0,start)
        for (const [hz,length,end] of notes) {
          if (hz) {
            osc.frequency.setValueAtTime(hz,t)
            if (end) osc.frequency.linearRampToValueAtTime(end,t+length)
            envelope.gain.setValueAtTime(0,t)
            envelope.gain.linearRampToValueAtTime(level,t+.005)
            envelope.gain.linearRampToValueAtTime(0,t+length)
          }
          t += length
        }
        osc.onended = () => voices.delete(osc)
        voices.add(osc)
        osc.start(start)
        osc.stop(t)
      } catch {
        voices.delete(osc)
        osc?.disconnect?.()
      }
    }
    const pitches = {C:0,D:2,E:4,F:5,G:7,A:9,B:11,ド:0,レ:2,ミ:4,ファ:5,ソ:7,ラ:9,シ:11}
    const sound = {
      play(effect='coin', volume=60) {
        const [wave, notes] = effects.get(effect) ?? effects.get('click')
        sequence(wave, notes, volume)
      },
      melody(notes='C4:0.2 E4:0.2 G4:0.3', volume=60) {
        const parsed = []
        for (const token of String(notes).trim().toUpperCase().split(/[\s,]+/,64)) {
          const match = /^(ファ|[A-GRドレミソラシ])([0-8])?(?::(\d*\.?\d+))?$/.exec(token)
          if (!match) continue
          const [,name,octave=4,length=.25] = match
          const offset = pitches[name] - 9 + (octave-4)*12
          parsed.push([name === 'R' ? 0 : 440 * 2 ** (offset/12), clamp(+length,.02,10)])
        }
        sequence('sine',parsed,volume)
      },
      stopAll() {
        for (const osc of voices) {
          try { osc.stop() } catch {}
        }
        voices.clear()
        try { context?.close()?.catch(() => {}) } catch {}
        resuming = undefined
        context = undefined
      }
    }

    const scores = new Map()
    const scoreKey = key => String(key ?? '').replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,64) || 'best'
    const reportHighScore = typeof window.__bcReportHighScore === 'function' ? window.__bcReportHighScore : null
    try { delete window.__bcReportHighScore } catch {}
    const scope = typeof window.__bcStandaloneScope === 'string' && window.__bcStandaloneScope
      ? window.__bcStandaloneScope : (location.pathname || 'default')
    const storageKey = key => 'basecraft:standalone:score:' + scope + ':' + key
    let warned = false
    function storageDenied() {
      if (warned) return
      warned = true
      showText('ハイスコアは ほぞんできないため、このページを ひらいている あいだだけ きろくします','')
    }
    function readScore(key) {
      if (!reportHighScore) {
        try {
          const stored = window.localStorage.getItem(storageKey(key))
          if (stored !== null && Number.isFinite(+stored) && +stored > (scores.get(key) ?? -Infinity))
            scores.set(key,+stored)
        } catch { storageDenied() }
      }
      return scores.get(key)
    }
    const highScore = {
      __hydrate(initial) {
        scores.clear()
        for (const [key,value] of Object.entries(initial ?? {}))
          if (Number.isFinite(value)) scores.set(scoreKey(key),value)
      },
      get(key='best', defaultValue=0) {
        return readScore(scoreKey(key)) ?? number(defaultValue)
      },
      save(key='best', score=0) {
        key = scoreKey(key)
        const value = number(score)
        const old = readScore(key)
        if (old !== undefined && old >= value) return old
        scores.set(key,value)
        if (reportHighScore) reportHighScore(key,value)
        else {
          try { window.localStorage.setItem(storageKey(key),String(value)) } catch { storageDenied() }
        }
        return value
      }
    }
    highScore.set = highScore.save

    let toast, hideTimer, currentSpeech
    function hideToast() {
      clearTimeout(hideTimer)
      toast?.remove()
      toast = undefined
    }
    function showText(text, prefix='文字でお知らせするよ　') {
      hideToast()
      toast = window.document.createElement('div')
      toast.setAttribute('role','status')
      toast.style.cssText = 'position:fixed;bottom:8px;left:5%;max-width:90%;background:#222;color:white;padding:8px;overflow-wrap:anywhere;pointer-events:none;z-index:9999'
      toast.textContent = prefix + text
      window.document.body.append(toast)
      hideTimer = setTimeout(hideToast,5000)
    }
    const speech = {
      say(text, rate=1) {
        speech.stop()
        const message = String(text ?? '').slice(0,300)
        if (!message) return
        try {
          if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
            const utterance = new window.SpeechSynthesisUtterance(message)
            currentSpeech = utterance
            utterance.lang = 'ja-JP'
            utterance.rate = clamp(number(rate),.5,2)
            utterance.onerror = () => {
              if (currentSpeech === utterance) showText(message)
            }
            window.speechSynthesis.speak(utterance)
            return
          }
        } catch {}
        showText(message)
      },
      stop() {
        currentSpeech = undefined
        try { window.speechSynthesis?.cancel() } catch {}
        hideToast()
      }
    }
    speech.cancel = speech.stop
    const notices = new Set()
    function notice(message) {
      if (!message || notices.has(message)) return
      notices.add(message)
      showText(message, '')
    }
    const sessions = Object.create(null)
    const names = {mic:'マイク', sensor:'センサー', camera:'カメラ'}
    const percent = v => clamp(number(v),0,100)
    function release(stream) {
      for (const track of stream.getTracks()) track.stop()
    }
    function stopDevice(key) {
      const session = sessions[key]
      if (!session) return
      delete sessions[key]
      if (deviceBridge) {
        deviceBridge.request(key,'stop')
        return
      }
      if (session?.stream) release(session.stream)
      session?.cleanup?.()
    }
    function failed(key, session) {
      if (sessions[key] !== session) return
      stopDevice(key)
      notice(names[key] + 'がつかえないよ。きょかやせっていをたしかめてね。')
    }
    async function startDevice(key, setup) {
      if (sessions[key]) return
      const session = sessions[key] = {seq:0, drawnSeq:0}
      try {
        if (deviceBridge) {
          await deviceBridge.request(key,'start')
          return
        }
        if (key !== 'sensor') {
          const constraints = key === 'mic' ? {audio:true} :
            {video:{facingMode:'user',width:160,height:160}}
          const stream = await window.navigator.mediaDevices.getUserMedia(constraints)
          // Permission may have arrived after stop, or after a new start.
          if (sessions[key] !== session) return release(stream)
          session.stream = stream
        }
        await setup(session)
      } catch { failed(key,session) }
    }
    deviceBridge?.onState(snap => {
      notice(snap.notice)
      for (const key of Object.keys(sessions)) {
        if (snap.active?.[key] === false) delete sessions[key]
        else sessions[key].state = snap
      }
      const cam = sessions.camera
      if (!cam || snap.cameraFrameDataUrl === undefined) return
      if (snap.cameraFrameDataUrl === null) {
        cam.frame = cam.url = null
        cam.drawnSeq = cam.seq
        return
      }
      if (cam.url === snap.cameraFrameDataUrl) return
      const seq = ++cam.seq
      const image = new window.Image()
      image.onload = () => {
        if (seq > cam.drawnSeq) {
          cam.drawnSeq = seq
          cam.frame = image
        }
      }
      image.src = cam.url = snap.cameraFrameDataUrl
    })

    async function openMic(session) {
      const audio = new (window.AudioContext || window.webkitAudioContext)()
      function resume() {
        try { audio.resume()?.catch(() => {}) } catch {}
      }
      session.cleanup = () => {
        window.removeEventListener('pointerdown',resume)
        window.removeEventListener('keydown',resume)
        audio.close()?.catch(() => {})
      }
      const analyser = audio.createAnalyser()
      analyser.fftSize = 1024
      audio.createMediaStreamSource(session.stream).connect(analyser)
      const samples = new Uint8Array(analyser.fftSize)
      session.read = () => {
        analyser.getByteTimeDomainData(samples)
        let total = 0
        for (const sample of samples) total += (sample-128)**2
        return Math.round(Math.sqrt(total/samples.length)*100/128)
      }
      if (audio.state === 'suspended') {
        resume()
        if (audio.state === 'suspended') {
          window.addEventListener('pointerdown',resume,{once:true})
          window.addEventListener('keydown',resume,{once:true})
        }
      }
    }
    const mic = {
      start: () => startDevice('mic',openMic),
      stop: () => stopDevice('mic'),
      volume: () => percent(sessions.mic?.read?.() ?? sessions.mic?.state?.micVolume),
      isLoud: (threshold=30) => mic.volume() >= number(threshold)
    }

    function openSensor(session) {
      const types = [window.DeviceOrientationEvent,window.DeviceMotionEvent].filter(Boolean)
      if (!types.length && !('ondeviceorientation' in window || 'ondevicemotion' in window)) {
        throw new Error()
      }
      const state = session.state = {}
      function orientation(event) {
        state.tiltLR = event.gamma
        state.tiltFB = event.beta
      }
      let previous
      const hasFiniteAxis = a => a && (Number.isFinite(a.x) || Number.isFinite(a.y) || Number.isFinite(a.z))
      function motion(event) {
        const gravity = event.accelerationIncludingGravity
        const a = hasFiniteAxis(gravity) ? gravity : event.acceleration
        if (!hasFiniteAxis(a)) return
        state.accelX = number(a?.x)
        state.accelY = number(a?.y)
        state.accelZ = number(a?.z)
        const strength = sensor.accel()
        const delta = Math.abs(strength - (previous ?? strength))
        previous = strength
        if (delta > 12) session.until = performance.now()+350
      }
      function listen() {
        window.addEventListener('deviceorientation',orientation)
        window.addEventListener('devicemotion',motion)
      }
      let button
      session.cleanup = () => {
        button?.remove()
        window.removeEventListener('deviceorientation',orientation)
        window.removeEventListener('devicemotion',motion)
      }
      const gated = types.filter(type => typeof type.requestPermission === 'function')
      if (!gated.length) return listen()
      button = window.document.createElement('button')
      button.textContent = 'センサーをきょかする'
      button.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:10000;padding:16px'
      button.onclick = async () => {
        button.remove()
        try {
          const results = await Promise.all(gated.map(type => type.requestPermission()))
          if (results.every(value => value === 'granted')) {
            if (sessions.sensor === session) listen()
            return
          }
        } catch {}
        failed('sensor',session)
      }
      window.document.body.append(button)
    }
    const sensor = {
      start: () => startDevice('sensor',openSensor),
      stop: () => stopDevice('sensor'),
      tilt: (axis='lr') => clamp(number(sessions.sensor?.state?.[axis==='fb'?'tiltFB':'tiltLR']),-90,90),
      accel(axis='strength') {
        const state = sessions.sensor?.state
        const x = number(state?.accelX), y = number(state?.accelY), z = number(state?.accelZ)
        return axis==='x'?x:axis==='y'?y:axis==='z'?z:Math.hypot(x,y,z)
      },
      isShaken: () => !!sessions.sensor?.state?.shaken || performance.now() < sessions.sensor?.until
    }

    async function openCamera(session) {
      const video = window.document.createElement('video')
      video.setAttribute('playsinline','')
      video.muted = true
      video.srcObject = session.stream
      let timer
      session.cleanup = () => {
        clearInterval(timer)
        video.pause()
        video.srcObject = null
      }
      await video.play()
      if (sessions.camera !== session) return
      session.frame = video
      const canvas = window.document.createElement('canvas')
      canvas.width = canvas.height = 16
      const ctx = canvas.getContext('2d',{willReadFrequently:true})
      if (!ctx) throw new Error()
      const grid = new Float32Array(256)
      const previous = new Float32Array(256)
      const state = session.state = {cameraGrid:grid}
      let first = true
      function sample() {
        if (video.readyState < 2) return
        try {
          ctx.drawImage(video,0,0,16,16)
          const pixels = ctx.getImageData(0,0,16,16).data
          let total = 0
          for (let i=0; i<256; i++) {
            const j = i*4
            const brightness = (pixels[j]*299 + pixels[j+1]*587 + pixels[j+2]*114)/2550
            grid[i] = first ? 0 : Math.abs(brightness-previous[i])
            previous[i] = brightness
            total += grid[i]
          }
          first = false
          state.cameraMotion = total/256
        } catch { failed('camera',session) }
      }
      timer = setInterval(sample,100)
      sample()
    }
    const camera = {
      start: () => startDevice('camera',openCamera),
      stop: () => stopDevice('camera'),
      draw(alpha=100) {
        const frame = sessions.camera?.frame, ctx = window.drawingContext
        if (!frame || !ctx || frame.readyState < 2) return
        ctx.save()
        try {
          ctx.globalAlpha = percent(alpha)/100
          ctx.translate(W(),0)
          ctx.scale(-1,1)
          ctx.drawImage(frame,0,0,W(),H())
        } finally { ctx.restore() }
      },
      motion: () => percent(sessions.camera?.state?.cameraMotion),
      motionAt(x=200,y=200) {
        const col = clamp(Math.floor((1-number(x)/W())*16),0,15)
        const row = clamp(Math.floor(number(y)/H()*16),0,15)
        return percent(sessions.camera?.state?.cameraGrid?.[row*16+col])
      }
    }
    const devices = {
      stopAll() {
        mic.stop()
        sensor.stop()
        camera.stop()
      }
    }
    if (!deviceBridge) window.addEventListener('pagehide',devices.stopAll)
    window.BaseCraft = {
      sprites, input, sound, highScore, speech, mic, sensor, camera, devices,
      collision: {
        hit:sprites.overlaps, distance,
        isNear: (x,y,u,v,t) => distance(x,y,u,v) <= number(t),
        touchesEdge(name, edge = 'any') {
          const s = items.get(name)
          if (!s) return false
          const r = s.size/2
          return ((edge === 'any' || edge === 'left') && s.x <= r) ||
            ((edge === 'any' || edge === 'right') && s.x >= W()-r) ||
            ((edge === 'any' || edge === 'top') && s.y <= r) ||
            ((edge === 'any' || edge === 'bottom') && s.y >= H()-r)
        }
      },
      math: {
        randomInt(min, max) {
          const a = number(min), b = number(max)
          const low = Math.ceil(Math.min(a,b)), high = Math.floor(Math.max(a,b))
          return low + Math.floor(Math.random() * (high-low+1))
        }
      },
      score: {
        set(v) { points = number(v) },
        add(v) { points += number(v) },
        get: () => points,
        draw: (x=10,y=20) => queueLabel('スコア ' + points,x,y)
      },
      timer: {
        start(seconds) { duration = Math.max(0,number(seconds)); started = performance.now() },
        remaining, elapsed,
        draw: (x=10,y=45) => queueLabel('残り' + remaining() + '秒',x,y)
      }
    }
  })();`
}
