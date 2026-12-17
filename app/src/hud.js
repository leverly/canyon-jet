const $ = (id) => document.getElementById(id);

function mmss(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export class Hud {
  constructor() {
    this.el = {
      hud: $('hud'),
      timer: $('timer'),
      score: $('score'),
      scoreChip: document.querySelector('.score-chip'),
      speed: $('speed'),
      pips: $('pips'),
      gateCount: $('gate-count'),
      lap: $('lap'),
      pos: $('pos'),
      board: $('board'),
      boost: $('boost-arc'),
      countdown: $('countdown'),
      toast: $('toast'),
      lineCue: $('line-cue'),
      resLines: $('res-lines'),
      minimap: $('minimap-panel'),
      loading: $('loading'),
      loadBar: $('load-bar'),
      loadStatus: $('load-status'),
      title: $('title'),
      bestLine: $('best-line'),
      pause: $('pause'),
      results: $('results'),
      resEyebrow: $('res-eyebrow'),
      resTitle: $('res-title'),
      resScore: $('res-score'),
      resTime: $('res-time'),
      resGates: $('res-gates'),
      resLaps: $('res-laps'),
      resLapBest: $('res-lapbest'),
      resBest: $('res-best'),
      resPlace: $('res-place'),
      resBoard: $('res-board'),
      resNote: $('res-note'),
      mute: $('mute'),
      comboPill: $('combo-pill'),
      comboVal: $('combo-val'),
      powerPill: $('power-pill'),
      powerVal: $('power-val'),
    };
    this.displayScore = 0;
    this.targetScore = 0;
    this.toastTimer = 0;
    this.lastSpeed = -1;
    this.lastTime = '';
    this.pips = [];
    this.pipTotal = 0;
    this.currentLap = 1;
    this.lapTotal = 3;
    this.setGates(0, 12);
  }

  show() {
    this.el.hud.classList.remove('hidden');
    if (this.el.minimap) this.el.minimap.classList.remove('hidden');
  }
  hide() {
    this.el.hud.classList.add('hidden');
    if (this.el.minimap) this.el.minimap.classList.add('hidden');
  }

  setLoading(pct, text) {
    if (this.el.loadBar) this.el.loadBar.style.width = `${Math.round(pct)}%`;
    if (text && this.el.loadStatus) this.el.loadStatus.textContent = text;
  }
  hideLoading() { this.el.loading.classList.add('hidden'); }

  showTitle(best, trackName) {
    this.el.title.classList.remove('hidden');
    this.el.bestLine.textContent = best > 0
      ? `BEST SCORE · ${trackName || 'THIS CIRCUIT'}  ${best.toLocaleString('en-US')}`
      : 'FIRST RUN ON THIS CIRCUIT — SET THE PACE';
  }
  hideTitle() { this.el.title.classList.add('hidden'); }

  showPause(on) { this.el.pause.classList.toggle('hidden', !on); }

  setTime(sec) {
    const text = mmss(sec);
    if (text !== this.lastTime) {
      this.el.timer.textContent = text;
      this.lastTime = text;
    }
    this.el.timer.classList.toggle('warn', sec <= 20 && sec > 10);
    this.el.timer.classList.toggle('danger', sec <= 10);
  }

  setScore(n) {
    this.targetScore = n;
  }

  tickScore(dt) {
    if (Math.abs(this.targetScore - this.displayScore) < 1) {
      this.displayScore = this.targetScore;
    } else {
      this.displayScore += (this.targetScore - this.displayScore) * Math.min(1, dt * 9);
    }
    const text = Math.round(this.displayScore).toLocaleString('en-US');
    if (this.el.score.textContent !== text) this.el.score.textContent = text;
  }

  flashScore() {
    this.el.scoreChip.classList.remove('flash');
    void this.el.scoreChip.offsetWidth;
    this.el.scoreChip.classList.add('flash');
  }

  setSpeed(kmh) {
    const v = Math.round(kmh);
    if (v !== this.lastSpeed) {
      this.el.speed.textContent = String(v);
      this.lastSpeed = v;
    }
  }

  setBoost(v) {
    const clamped = Math.max(0, Math.min(1, v));
    const circ = 163.4;
    this.el.boost.style.strokeDashoffset = String(circ * (1 - clamped));
    this.el.boost.classList.toggle('low', clamped < 0.22);
  }

  setGates(cleared, total = this.pipTotal) {
    this.cleared = cleared;
    if (total !== this.pipTotal) {
      this.el.pips.innerHTML = '';
      this.pips = [];
      this.pipTotal = total;
      for (let i = 0; i < total; i++) {
        const p = document.createElement('i');
        this.el.pips.appendChild(p);
        this.pips.push(p);
      }
    }
    this.updateGates();
  }

  setLap(lap, total = 3) {
    this.currentLap = lap;
    this.lapTotal = total;
    this.el.lap.textContent = `${lap} / ${total}`;
    this.updateGates();
  }

  updateGates() {
    // Keep 4/4 until the finish line, not just until the last gate.
    const perLap = this.pipTotal / this.lapTotal;
    const start = (this.currentLap - 1) * perLap;
    const count = Math.max(0, Math.min(perLap, this.cleared - start));
    this.el.gateCount.textContent = `${count} / ${perLap}`;
    this.pips.forEach((pip, i) => {
      pip.classList.toggle('done', i < this.cleared);
      pip.classList.toggle('next', i === this.cleared && i < start + perLap);
      pip.classList.toggle('lap-edge', (i + 1) % perLap === 0);
    });
  }

  setCombo(mult) {
    const pill = this.el.comboPill;
    if (!pill) return;
    if (mult > 1) {
      pill.classList.remove('hidden');
      if (this.el.comboVal) this.el.comboVal.textContent = `x${mult}`;
    } else {
      pill.classList.add('hidden');
    }
  }

  setPower({ shield = 0, turbo = 0 } = {}) {
    const pill = this.el.powerPill;
    if (!pill) return;
    if (shield > 0) {
      pill.classList.remove('hidden', 'turbo');
      if (this.el.powerVal) this.el.powerVal.textContent = `SHIELD ${shield.toFixed(1)}s`;
    } else if (turbo > 0) {
      pill.classList.remove('hidden');
      pill.classList.add('turbo');
      if (this.el.powerVal) this.el.powerVal.textContent = `TURBO ${turbo.toFixed(1)}s`;
    } else {
      pill.classList.add('hidden');
    }
  }

  setPosition(rank, total = 6) {
    const el = this.el.pos;
    if (!el) return;
    const html = `<b>${rank}</b><i>/${total}</i>`;
    if (el.innerHTML !== html) el.innerHTML = html;
    el.classList.toggle('lead', rank === 1);
    el.classList.toggle('back', rank > Math.ceil(total / 2));
  }

  setBoard(list, playerIndex) {
    const el = this.el.board;
    if (!el) return;
    const rows = list.map((e, i) => {
      const cls = `${e.isPlayer ? 'me' : ''}${e.finished ? ' fin' : ''}`;
      const state = e.finished ? 'FIN' : `L${Math.min(3, e.lap)}`;
      return `<li class="${cls}"><span class="pl">${i + 1}</span><i style="background:${e.color}"></i><span class="nm">${e.name}</span><span class="lp">${state}</span></li>`;
    }).join('');
    if (this.lastBoard !== rows) {
      this.lastBoard = rows;
      el.innerHTML = rows;
    }
  }

  setCountdown(text) {
    const el = this.el.countdown;
    if (text == null) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    if (el.textContent !== text) {
      el.textContent = text;
      el.style.animation = 'none';
      void el.offsetWidth;
      el.style.animation = '';
    }
  }

  toast(msg, bad = false) {
    const el = this.el.toast;
    el.textContent = msg;
    el.classList.toggle('bad', bad);
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), 1500);
  }

  setLine(text = '', seconds = 0, state = 'active') {
    this.lineTimer = seconds;
    this.el.lineCue.textContent = text;
    this.el.lineCue.dataset.state = state;
    this.el.lineCue.classList.toggle('hidden', !text);
  }

  tickLine(dt) {
    if (this.lineTimer > 0 && (this.lineTimer -= dt) <= 0) this.setLine();
  }

  showResults({ reason, score, timeLeft, gates, laps, lap, lapTimes, totalLaps, best, totalGates, rank, field, board, lines }) {
    this.el.resLines.textContent = String(lines);
    this.el.results.classList.remove('hidden');
    const finished = reason === 'finish';
    this.el.resEyebrow.textContent = finished ? 'RACE COMPLETE' : 'TIME UP';
    this.el.resTitle.textContent = finished ? (rank === 1 ? 'VICTORY' : 'FINISH') : 'TIME UP';
    this.el.resScore.textContent = Math.round(score).toLocaleString('en-US');
    this.el.resTime.textContent = mmss(timeLeft);
    this.el.resGates.textContent = `${gates} / ${totalGates}`;
    if (this.el.resPlace) {
      const suffix = rank === 1 ? 'ST' : rank === 2 ? 'ND' : rank === 3 ? 'RD' : 'TH';
      this.el.resPlace.textContent = rank ? `${rank}${suffix} / ${field}` : '—';
      this.el.resPlace.classList.toggle('podium', rank > 0 && rank <= 3);
    }
    if (this.el.resLaps) {
      this.el.resLaps.textContent = finished
        ? `${totalLaps} / ${totalLaps}`
        : `${Math.max(0, laps)} / ${totalLaps}  (L${Math.min(lap, totalLaps)})`;
    }
    if (this.el.resLapBest) {
      const bestLap = lapTimes && lapTimes.length ? Math.min(...lapTimes) : null;
      this.el.resLapBest.textContent = bestLap == null ? '—' : `${bestLap.toFixed(1)}s`;
    }
    this.el.resBest.textContent = Math.round(best).toLocaleString('en-US');
    if (this.el.resBoard) {
      if (board && board.length) {
        this.el.resBoard.innerHTML = board.map((e, i) => {
          const cls = e.isPlayer ? 'me' : '';
          const time = e.finished && e.finishTime != null ? `FIN ${e.finishTime.toFixed(1)}s` : `L${Math.min(3, e.lap)}`;
          return `<li class="${cls}"><span class="pl">${i + 1}</span><i style="background:${e.color}"></i><span class="nm">${e.name}</span><span class="tm">${time}</span></li>`;
        }).join('');
        this.el.resBoard.classList.remove('hidden');
      } else {
        this.el.resBoard.innerHTML = '';
        this.el.resBoard.classList.add('hidden');
      }
    }
    const place = rank ? `在六条船里拿到 P${rank}。` : '';
    this.el.resNote.textContent = finished
      ? `${place}${rank === 1 ? '整条峡谷都在你船尾的浪里。' : score >= best ? '新的最高分。这条环道记住你了。' : '下一把试试盯住领先船的尾流，出弯再抢线。'}`
      : '时间到。检查点给的时间奖励，得靠提前量去换 —— 六条船、三圈的账要一起算。';
  }
  hideResults() { this.el.results.classList.add('hidden'); }

  setMuted(m) { this.el.mute.textContent = m ? 'SOUND OFF' : 'SOUND ON'; }
}
