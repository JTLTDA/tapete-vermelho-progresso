/* Tapete Vermelho · Progresso ao vivo — tela única, sem dependências */
(function () {
  'use strict';

  var CFG = window.TAPETE_CFG || {};
  var GIST = CFG.gist || 'https://gist.githubusercontent.com/JTLTDA/454fe6433f4e6c22bf198610161da62b/raw/estado.json';
  var TUNEL_INICIAL = CFG.tunel || '';
  var LOCAL_SNAP = CFG.snapshot || 'dados.json';
  var INTERVALO_VIVO = 3000;
  var INTERVALO_RESERVA = 8000;
  var INTERVALO_OFFLINE = 6000;

  var $ = function (id) { return document.getElementById(id); };
  var el = {
    app: $('app'), chipLive: $('chip-live'), liveTxt: $('live-txt'), desdeRot: $('desde-rot'), desde: $('desde'),
    hora: $('hora'), data: $('data'),
    falasProntas: $('falas-prontas'), falasTotal: $('falas-total'), barraFalas: $('barra-falas'), falasMin: $('falas-min'), falasSelo: $('falas-selo'), vozes: $('vozes'),
    quizProntos: $('quiz-prontos'), quizTotal: $('quiz-total'), quizPct: $('quiz-pct'), quizFaltam: $('quiz-faltam'), quizMarco: $('quiz-marco'),
    barraQuiz: $('barra-quiz'), catBarra: $('cat-barra'), quizLegenda: $('quiz-legenda'),
    cardAgora: $('card-agora'), agoraRotulo: $('agora-rotulo'), agoraNum: $('agora-num'), agoraTags: $('agora-tags'), agoraTexto: $('agora-texto'),
    agoraPe: $('agora-pe'), agoraDecorrido: $('agora-decorrido'), agoraEsperado: $('agora-esperado'), barraAgora: $('barra-agora'),
    agoraDecorridoRot: $('agora-decorrido-rot'), agoraEsperadoRot: $('agora-esperado-rot'),
    ritmoMin: $('ritmo-min'), ritmoHora: $('ritmo-hora'), ritmoBase: $('ritmo-base'),
    etaHora: $('eta-hora'), etaQuando: $('eta-quando'), etaResta: $('eta-resta'), faltaTempo: $('falta-tempo'), faltaPerg: $('falta-perg'),
    sparkSvg: $('spark-svg'), sparkNota: $('spark-nota'),
    histLista: $('historico-lista'),
    agentesLista: $('agentes-lista'),
    filaItens: $('fila-itens'), filaNota: $('fila-nota'),
    rodapeFonte: $('rodape-fonte'), pontoVerde: document.querySelector('.ponto-verde')
  };

  /* ------------------------------------------------------------ utilidades */
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtMMSS(seg) {
    seg = Math.max(0, Math.floor(seg));
    var m = Math.floor(seg / 60), s = seg % 60;
    return pad2(m) + ':' + pad2(s);
  }
  function fmtMMSS_H(seg) {
    seg = Math.max(0, Math.floor(seg));
    var h = Math.floor(seg / 3600), m = Math.floor((seg % 3600) / 60), s = seg % 60;
    if (h > 0) return h + ' h ' + pad2(m) + ' min';
    if (m > 0) return pad2(m) + ':' + pad2(s);
    return '00:' + pad2(s);
  }
  var CAT_ICONE = {
    antigos: 'i-claquete', novos: 'i-ingresso', series: 'i-tv', novelas: 'i-coracao',
    desenhos: 'i-paleta', animes: 'i-raio', bonus: 'i-presente'
  };
  var AGENTE_ICONE = { voicestudio: 'i-claquete', narrador: 'i-microfone', progresso: 'i-pulso', jogo: 'i-controle' };
  function corHex(c) {
    if (!c) return '#ffd27a';
    c = String(c).trim();
    if (/^#[0-9a-f]{3}$/i.test(c)) return '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
    return /^#[0-9a-f]{6}$/i.test(c) ? c : '#ffd27a';
  }
  function rgba(hex, a) {
    var h = corHex(hex);
    return 'rgba(' + parseInt(h.slice(1, 3), 16) + ',' + parseInt(h.slice(3, 5), 16) + ',' + parseInt(h.slice(5, 7), 16) + ',' + a + ')';
  }
  function icone(nome, cls) {
    return '<svg class="ic' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#' + nome + '"/></svg>';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function setText(node, txt) { if (node && node.textContent !== txt) node.textContent = txt; }
  function setHTML(node, html) { if (node && node._html !== html) { node._html = html; node.innerHTML = html; } }

  /* ------------------------------------------------------------ estado local */
  var S = {
    estado: null,            // último estado recebido
    recebidoEm: 0,           // ms local em que foi recebido
    fonte: '',               // 'vivo' | 'reserva' | 'snapshot'
    tunel: TUNEL_INICIAL,
    tunelTentado: '',
    deslocamento: 0,         // servidorSeg - localSeg
    deslocOk: false,
    falhasVivo: 0,
    falhasTotal: 0,
    ultimoOkEm: 0,
    consultando: false,
    timerPoll: null,
    timerTick: null,
    agoraId: null,
    histPrimeiro: true,
    origemLabel: ''
  };

  /* ------------------------------------------------------------ relógio */
  function servidorAgora() {
    // segundos no relógio do alimentador
    return (Date.now() / 1000) + S.deslocOk * S.deslocamento;
  }
  function idadeEstado() {
    if (!S.estado) return 0;
    return Math.max(0, servidorAgora() - S.estado.ts);
  }

  /* ------------------------------------------------------------ rede */
  function fetchJSON(url, timeoutMs) {
    var ctrl = window.AbortController ? new AbortController() : null;
    var t = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 7000) : null;
    var sep = url.indexOf('?') >= 0 ? '&' : '?';
    var u = url + sep + '_=' + Date.now();
    return fetch(u, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined, mode: 'cors', credentials: 'omit' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      })
      .then(function (txt) {
        if (t) clearTimeout(t);
        if (!txt || txt.charAt(0) !== '{') throw new Error('resposta inválida');
        return JSON.parse(txt);
      })
      .catch(function (e) { if (t) clearTimeout(t); throw e; });
  }

  function aplicar(estado, fonte) {
    if (!estado || typeof estado.ts !== 'number') return false;
    var agoraLocal = Date.now() / 1000;
    var anteriorTs = S.estado ? S.estado.ts : 0;
    // relógio: só calibra com fonte ao vivo ou reserva (não com snapshot local)
    if (fonte !== 'snapshot') {
      var lat = S.rttMedio || 0.15;
      S.deslocamento = (agoraLocal - lat / 2) - estado.ts;
      S.deslocOk = true;
    } else if (!S.deslocOk) {
      S.deslocamento = 0; S.deslocOk = true;
    }
    if (estado.ts < anteriorTs && S.estado && mesmaOrigem(fonte, S.fonte)) {
      // resposta velha de cache: ignora
      return false;
    }
    S.estado = estado;
    S.recebidoEm = Date.now();
    S.fonte = fonte;
    S.falhasTotal = 0;
    if (estado.tunel && estado.tunel !== S.tunel) {
      S.tunel = estado.tunel;
    }
    render();
    return true;
  }
  function mesmaOrigem(a, b) { return (a === 'vivo') === (b === 'vivo'); }

  function tentarFonte(url, fonte, timeout) {
    var t0 = performance.now();
    return fetchJSON(url, timeout || 6500).then(function (d) {
      var dur = (performance.now() - t0) / 1000;
      S.rttMedio = S.rttMedio ? (S.rttMedio * 0.7 + dur * 0.3) : dur;
      var ok = aplicar(d, fonte);
      if (fonte === 'reserva' && d.tunel && !S.tunel) S.tunel = d.tunel;
      return ok;
    });
  }

  function lerSnapshotLocal() {
    return tentarFonte(LOCAL_SNAP, 'snapshot', 4000).then(function () {
      if (!S.tunel) { /* nada */ }
    });
  }

  function ciclo() {
    if (S.consultando) return;
    S.consultando = true;
    var proximo = INTERVALO_VIVO;

    var p;
    if (S.tunel) {
      p = tentarFonte(S.tunel + '/estado.json', 'vivo', 6000).then(function (ok) {
        if (ok) { S.falhasVivo = 0; S.origemLabel = 'ao vivo'; return 'vivo'; }
        throw new Error('sem dados');
      }).catch(function () {
        S.falhasVivo++;
        // busca a URL atual no gist; se mudou, volta ao vivo; senão segue pela reserva
        return tentarFonte(GIST, 'reserva', 9000).then(function () {
          var novo = S.estado && S.estado.tunel;
          if (novo && novo !== S.tunel && S.falhasVivo >= 2) {
            S.tunel = novo; S.falhasVivo = 0;
            proximo = 2500;
          } else {
            proximo = S.falhasVivo >= 3 ? INTERVALO_RESERVA : 2500;
          }
          return 'reserva';
        }).catch(function () {
          proximo = 2500;
          throw new Error('reserva falhou');
        });
      });
    } else {
      p = tentarFonte(GIST, 'reserva', 9000).then(function () {
        if (S.estado && S.estado.tunel) {
          S.tunel = S.estado.tunel;
          proximo = 1200; // volta para o ao vivo no próximo ciclo
        } else { proximo = INTERVALO_RESERVA; }
        return 'reserva';
      });
    }

    p.then(function () {
      S.ultimoOkEm = Date.now();
      S.consultando = false;
      if (proximo === INTERVALO_RESERVA) S.tunelTentado = '';
      agendar(proximo);
    }).catch(function () {
      S.falhasTotal++;
      S.consultando = false;
      if (S.falhasTotal <= 2) {
        // tenta o gist como reserva se ainda não tentou
        tentarFonte(GIST, 'reserva', 9000).then(function () {
          S.ultimoOkEm = Date.now();
          agendar(S.falhasVivo >= 2 ? INTERVALO_RESERVA : 2000);
          if (S.fonte === 'reserva' && S.estado && S.estado.tunel) { S.tunel = S.estado.tunel; }
        }).catch(function () {
          if (S.falhasTotal === 3) {
            lerSnapshotLocal().catch(function () { }).then(function () {
              agendar(INTERVALO_OFFLINE);
              render();
            });
          } else {
            agendar(INTERVALO_OFFLINE);
            render();
          }
        });
      } else {
        if (S.falhasTotal % 8 === 0) {
          // tenta redescobrir o túnel pelo gist
          tentarFonte(GIST, 'reserva', 9000).then(function () {
            if (S.estado && S.estado.tunel) { S.tunel = S.estado.tunel; S.falhasVivo = 0; }
            S.ultimoOkEm = Date.now();
            agendar(S.tunel ? 1500 : INTERVALO_RESERVA);
          }).catch(function () { agendar(INTERVALO_OFFLINE); });
        } else {
          agendar(S.tunel ? 4000 : INTERVALO_OFFLINE);
        }
        render();
      }
    });
  }

  function agendar(ms) {
    if (S.timerPoll) clearTimeout(S.timerPoll);
    S.timerPoll = setTimeout(ciclo, ms);
  }

  /* ------------------------------------------------------------ render: topo / conexão */
  function renderConexao() {
    var idade = S.estado ? idadeEstado() : null;
    var live = S.estado && S.fonte === 'vivo' && S.falhasVivo === 0;
    var reserva = S.estado && S.fonte === 'reserva';
    var snap = S.estado && S.fonte === 'snapshot';
    var est = 'ok', txt = 'AO VIVO', rot = 'atualizado há';
    if (!S.estado) { est = 'offline'; txt = 'CONECTANDO'; rot = 'aguardando'; }
    else if (live) {
      if (idade > 45) { est = 'degradado'; txt = 'AO VIVO'; }
    } else if (reserva) { est = 'degradado'; txt = 'VIA RESERVA'; rot = 'sincronizado há'; }
    else if (snap) { est = 'offline'; txt = 'ÚLTIMO ESTADO'; rot = 'salvo há'; }
    else { est = 'offline'; txt = S.falhasTotal > 2 ? 'SEM SINAL' : 'RECONECTANDO'; rot = 'tentando há'; }

    el.chipLive.dataset.estado = est === 'ok' ? 'ok' : est;
    setText(el.liveTxt, txt);
    setText(el.desdeRot, rot);
    if (S.estado) {
      var seg = idade;
      setText(el.desde, fmtMMSS(seg));
    } else {
      setText(el.desde, '…');
    }
    el.app.dataset.conexao = live ? 'vivo' : (reserva ? 'reserva' : (snap ? 'snapshot' : 'offline'));
    if (el.rodapeFonte) setText(el.rodapeFonte, live ? 'ao vivo' : (reserva ? 'via reserva (atualiza a cada 25 s)' : (snap ? 'último estado salvo' : 'sem sinal')));
    if (el.pontoVerde) el.pontoVerde.dataset.estado = est === 'ok' ? 'ok' : est;

    // relógio do servidor
    if (S.estado) {
      var now = new Date(servidorAgora() * 1000);
      setText(el.hora, pad2(now.getHours()) + ':' + pad2(now.getMinutes()) + ':' + pad2(now.getSeconds()));
      setText(el.data, pad2(now.getDate()) + '/' + pad2(now.getMonth() + 1) + '/' + now.getFullYear());
    }
  }

  /* ------------------------------------------------------------ render: falas */
  function renderFalas(f, ja) {
    setText(el.falasProntas, String(f.prontas));
    setText(el.falasTotal, String(f.total));
    el.barraFalas.style.width = Math.min(100, f.pct) + '%';
    var min = (f.prontas >= f.total)
      ? f.total + ' falas · 5 vozes · ' + f.duracao_txt + ' de áudio'
      : f.prontas + ' de ' + f.total + ' falas prontas · ' + Math.round(f.pct) + '% concluído';
    setText(el.falasMin, min);
    if (el.falasSelo) el.falasSelo.hidden = !(f.prontas >= f.total);

    var vozes = f.vozes || [];
    if (vozes.length && !ja.vozes) {
      el.vozes.innerHTML = vozes.map(function (v) {
        return '<li class="voz' + (v.prontas >= v.total ? ' ok' : '') + '" title="' + esc(v.nome + (v.catalogo ? ' · ' + v.catalogo : '') + ' — ' + v.prontas + '/' + v.total + ' falas') + '">' +
          '<i style="background:' + corHex(v.cor) + ';color:' + corHex(v.cor) + '"></i><b>' + esc(v.nome) + '</b><span>' + v.prontas + '/' + v.total + '</span></li>';
      }).join('');
    }
  }

  /* ------------------------------------------------------------ render: quiz */
  function renderQuiz(q, ja) {
    setText(el.quizProntos, String(q.prontos));
    setText(el.quizTotal, String(q.total));
    el.barraQuiz.style.width = Math.min(100, q.pct) + '%';
    setText(el.quizPct, (q.pct >= 100 ? '100' : (Math.floor(q.pct * 10) / 10).toString().replace('.', ',')) + '%');
    setHTML(el.quizFaltam, 'faltam <b>' + q.restantes + '</b>');
    if (q.marco) {
      setHTML(el.quizMarco, '<span class="rot-extra">próxima meta: </span><b>' + q.marco.valor + '</b> · faltam <b>' + q.marco.faltam + '</b>');
    } else {
      setHTML(el.quizMarco, '<b>meta atingida</b> · ' + q.total + ' de ' + q.total);
    }

    // barra segmentada por categoria
    var cats = q.por_cat || [];
    var totalCat = cats.reduce(function (a, c) { return a + c.total; }, 0) || 1;
    var segHtml = cats.map(function (c) {
      var w = (c.total / totalCat) * 100;
      var pf = c.total ? (c.prontos / c.total) * 100 : 0;
      return '<i style="flex:' + c.total + ' 1 0" title="' + esc(c.label + ': ' + c.prontos + '/' + c.total) + '"><b style="width:' + pf.toFixed(2) + '%;background:' + corHex(c.cor) + '"></b></i>';
    }).join('');
    setHTML(el.catBarra, segHtml);

    // legenda: prioriza categorias em andamento (maior restante) + bônus
    var ordem = cats.slice().sort(function (a, b) {
      var fa = a.total - a.prontos, fb = b.total - b.prontos;
      if ((fa === 0) !== (fb === 0)) return fa === 0 ? 1 : -1;
      return fb - fa;
    });
    var legenda = ordem.filter(function (c) { return c.cat !== 'bonus'; }).slice(0, 6);
    var bonus = cats.filter(function (c) { return c.cat === 'bonus'; })[0];
    if (bonus) legenda.push(bonus);
    var lgHtml = legenda.map(function (c) {
      var todo = c.prontos >= c.total;
      return '<span class="' + (todo ? 'lg-tudo' : '') + '" style="--c:' + corHex(c.cor) + '"><i style="background:' + corHex(c.cor) + '"></i>' + esc(c.label) + ' <em>' + c.prontos + '/' + c.total + '</em></span>';
    }).join('');
    setHTML(el.quizLegenda, lgHtml);
  }

  /* ------------------------------------------------------------ render: agora */
  function renderAgora(est, ja) {
    var q = est.agora, lote = est.lote || {};
    var card = el.cardAgora;
    var modo = 'gerando';
    if (q && lote.estado === 'gerando') modo = 'gerando';
    else if (lote.estado === 'concluido') modo = 'concluido';
    else if (q) modo = 'pausado';
    else if (lote.estado === 'entre_perguntas') modo = 'iniciando';
    else modo = 'pausado';
    if (!est) modo = 'vazio';
    card.dataset.modo = modo;

    if (lote.estado === 'concluido' && !q) {
      setText(el.agoraRotulo, 'Quiz concluído');
      setHTML(el.agoraNum, '');
      setHTML(el.agoraTags, '<span class="tag tag-cat" style="--c:#7fe0a5">' + icone('i-trofeu') + '500 perguntas prontas</span>');
      setText(el.agoraTexto, 'As 500 perguntas do Quiz estão prontas. A dublagem do Tapete Vermelho foi concluída.');
      el.agoraPe.style.display = 'none';
      return;
    }
    if (!q) {
      setText(el.agoraRotulo, modo === 'iniciando' ? 'Preparando a próxima pergunta' : (est ? 'Aguardando o motor' : 'Conectando'));
      setHTML(el.agoraNum, '');
      setHTML(el.agoraTags, '');
      setText(el.agoraTexto, est ? (lote.estado === 'entre_perguntas' ? 'Escolhendo a próxima pergunta da fila…' : (lote.estado === 'sem_backend' ? 'O motor VoiceStudio não respondeu. O supervisor vai tentar reerguê-lo.' : 'O lote do Quiz está sem atividade no momento.')) : 'Conectando ao painel de dublagem…');
      el.agoraPe.style.display = 'none';
      return;
    }
    el.agoraPe.style.display = '';
    setText(el.agoraRotulo, modo === 'gerando' ? 'Gerando agora' : (modo === 'pausado' ? 'Pergunta em andamento (sem sinal do motor)' : 'Última pergunta em andamento'));
    setHTML(el.agoraNum, 'pergunta <b>' + esc(q.rotulo_num) + '</b> de ' + esc(est.quiz.total));

    var dif = q.d === 2 || q.d === '2' ? 'nível 2 · difícil' : 'nível 1 · fácil';
    var tags = '<span class="tag tag-cat" style="--c:' + corHex(q.cor) + '">' + icone(CAT_ICONE[q.cat] || 'i-estrela') + esc(q.cat_label) + '</span>' +
      '<span class="tag tag-dif' + (q.d === 2 || q.d === '2' ? ' n2' : '') + '">' + icone('i-ampulheta') + dif + '</span>';
    if (q.tentativa > 1) tags += '<span class="tag tag-tent">' + icone('i-alerta') + 'tentativa ' + q.tentativa + '</span>';
    if (modo !== 'gerando') tags += '<span class="tag tag-dif">' + icone('i-pulso') + esc(lote.texto || 'em espera') + '</span>';
    setHTML(el.agoraTags, tags);

    if (S.agoraId !== q.id) {
      S.agoraId = q.id;
      el.agoraTexto.textContent = q.texto;
      el.agoraTexto.classList.remove('troca');
      void el.agoraTexto.offsetWidth;
      el.agoraTexto.classList.add('troca');
    } else if (el.agoraTexto.textContent !== q.texto) {
      el.agoraTexto.textContent = q.texto;
    }

    // cronômetro vivo
    var extra = modo === 'gerando' ? idadeEstado() : 0;
    var decorrido = (q.decorrido_s || 0) + extra;
    var esperado = q.esperado_s || 105;
    setText(el.agoraDecorrido, fmtMMSS(decorrido));
    setText(el.agoraEsperado, fmtMMSS(esperado));
    var pct = Math.min(97, Math.max(2, (decorrido / esperado) * 100));
    el.barraAgora.style.width = pct.toFixed(1) + '%';
    setText(el.agoraDecorridoRot, modo === 'gerando' ? 'gerando há' : 'parou em');
    el.agoraDecorridoRot.innerHTML = (modo === 'gerando' ? 'gerando há ' : 'tempo decorrido ') + '<b id="agora-decorrido">' + fmtMMSS(decorrido) + '</b>';
    el.agoraDecorrido = $('agora-decorrido');
    if (modo === 'gerando') {
      if (decorrido > esperado * 1.15) setText(el.agoraEsperadoRot, 'acima da média');
      else setText(el.agoraEsperadoRot, 'média ' + fmtMMSS(esperado));
      el.agoraEsperadoRot.innerHTML = (decorrido > esperado * 1.15 ? 'acima da ' : '') + 'média <b id="agora-esperado">' + fmtMMSS(esperado) + '</b>';
      el.agoraEsperado = $('agora-esperado');
    }
  }

  /* ------------------------------------------------------------ render: ritmo / ETA */
  function renderRitmo(est, ja) {
    var r = est.ritmo || {}, eta = est.eta || {}, q = est.quiz;
    var minPor = r.min_por_pergunta || 0;
    setText(el.ritmoMin, (Math.round(minPor * 100) / 100).toString().replace('.', ','));
    setText(el.ritmoHora, r.per_hora ? ('≈ ' + (Math.round(r.per_hora * 10) / 10).toString().replace('.', ',') + ' perguntas por hora') : '—');
    setText(el.ritmoBase, 'mediana de ' + (r.amostra || 0) + ' perguntas');

    setText(el.etaHora, eta.concluido ? 'Pronto' : (eta.hora || '--:--'));
    setText(el.etaQuando, eta.concluido ? 'Quiz completo' : (eta.txt || '—'));
    var restaSeg = Math.max(0, eta.ts - servidorAgora());
    setText(el.etaResta, eta.concluido ? '0 min restantes' : fmtMMSS_H(restaSeg) + ' restantes');
    setText(el.faltaTempo, eta.concluido ? '0 min' : fmtMMSS_H(q.restantes * (r.seg_por_pergunta || 0)));
    setText(el.faltaPerg, q.restantes === 0 ? 'nenhuma pergunta pendente' : (q.restantes + ' perguntas · ' + q.falhas.length + (q.falhas.length === 1 ? ' falha' : ' falhas')));

    // sparkline / barras de ritmo
    var iv = r.intervalos_min || [];
    var svg = el.sparkSvg;
    var W = svg.clientWidth || 300, H = svg.clientHeight || 46;
    if (!W || !H) { W = 300; H = 46; }
    if (!iv.length) {
      svg.innerHTML = '';
      setText(el.sparkNota, 'coletando o ritmo…');
      return;
    }
    var maxV = Math.max.apply(null, iv) * 1.12 || 1;
    var minV = Math.min.apply(null, iv);
    var n = iv.length;
    var gap = 3, bw = Math.max(3, (W - gap * (n - 1)) / n);
    var baseY = H - 9, topY = 5;
    var partes = ['<defs><linearGradient id="sb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe2a1"/><stop offset="1" stop-color="#c2273a"/></linearGradient></defs>'];
    // linha tracejada da média
    var media = iv.reduce(function (a, b) { return a + b; }, 0) / n;
    var yMedia = baseY - (media / maxV) * (baseY - topY);
    partes.push('<line x1="0" y1="' + yMedia.toFixed(1) + '" x2="' + W + '" y2="' + yMedia.toFixed(1) + '" stroke="rgba(255,210,122,.28)" stroke-width="1" stroke-dasharray="3 3"/>');
    for (var i = 0; i < n; i++) {
      var v = iv[i];
      var h = Math.max(2, (v / maxV) * (baseY - topY));
      var x = i * (bw + gap);
      var y = baseY - h;
      var recente = i >= n - 1;
      partes.push('<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="' + Math.min(2.5, bw / 2.5).toFixed(1) + '" fill="url(#sb)" opacity="' + (recente ? '1' : (0.42 + 0.5 * (i / n)).toFixed(2)) + '"/>');
    }
    // rótulo do último valor
    var ux = (n - 1) * (bw + gap) + bw / 2;
    var uy = Math.max(9, baseY - Math.max(2, (iv[n - 1] / maxV) * (baseY - topY)) - 3);
    var txt = (Math.round(iv[n - 1] * 100) / 100).toString().replace('.', ',') + ' min';
    var anchor = ux > W - 44 ? 'end' : 'middle';
    var tx = anchor === 'end' ? W : ux;
    partes.push('<text x="' + tx.toFixed(1) + '" y="' + uy.toFixed(1) + '" text-anchor="' + anchor + '" font-size="9.5" font-weight="700" fill="#ffe6b4" font-family="Segoe UI, sans-serif">' + txt + '</text>');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.innerHTML = partes.join('');
    setText(el.sparkNota, 'últimas ' + n + ' perguntas · mediana ' + (Math.round(media * 100) / 100).toString().replace('.', ',') + ' min');
  }

  /* ------------------------------------------------------------ render: histórico */
  function renderHistorico(est, ja) {
    var h = est.historico || [];
    var mostra = h.slice(0, 8);
    if (!mostra.length) {
      setHTML(el.histLista, '<li class="hist-item"><span class="hist-q">Nenhuma pergunta concluída ainda.</span></li>');
      return;
    }
    var html = mostra.map(function (d, i) {
      var dur = d.duracao_s != null ? (d.duracao_s.toFixed(1).replace('.', ',') + 's') : '';
      var gen = d.gen_s != null ? ((Math.round(d.gen_s * 10) / 10).toString().replace('.', ',') + 's') : '—';
      var sim = d.sim != null ? ('sim ' + (Math.round(d.sim * 100) / 100).toString().replace('.', ',')) : '';
      var diff = d.tentativa > 1 ? ' <span class="tag-tent" style="padding:0 .4em;border-radius:6px">t' + d.tentativa + '</span>' : '';
      var titulo = d.texto + ' · ' + d.cat_label + (gen !== '—' ? ' · gerada em ' + gen : '') + (dur ? ' · áudio ' + dur : '') + (sim ? ' · timbre ' + sim : '');
      return '<li class="hist-item" title="' + esc(titulo) + '">' +
        '<span class="hist-check">' + icone('i-check') + '</span>' +
        '<span class="hist-txt"><b class="hist-num">#' + esc(d.rotulo_num) + '</b><span class="hist-q">' + esc(d.texto) + diff + '</span></span>' +
        '<span class="hist-meta"><i class="hd-dot" style="background:' + corHex(d.cor) + '"></i><b>' + esc(d.quando) + '</b>' + (gen !== '—' ? '<em>' + gen + '</em>' : '') + '</span></li>';
    }).join('');
    if (ja.hist !== html) setHTML(el.histLista, html);
    ja.hist = html;
  }

  /* ------------------------------------------------------------ render: agentes */
  function renderAgentes(est, ja) {
    var ags = est.agentes || [];
    var CURTO = { trabalhando: 'ativo', gerando: 'gerando', aguardando: 'em espera', concluido: 'feito', online: 'online', atencao: 'atenção' };
    var html = ags.map(function (a) {
      var ic = AGENTE_ICONE[a.id] || 'i-estrela';
      var curto = CURTO[a.estado] || a.estado_txt;
      if (a.id === 'progresso') curto = 'online';
      return '<li class="agente" data-estado="' + esc(a.estado) + '">' +
        '<span class="avatar" style="--c:' + corHex(a.cor) + '">' + icone(ic) + '</span>' +
        '<span class="agente-nome"><b>' + esc(a.nome) + '</b><span class="st" data-e="' + esc(a.estado) + '"><span class="st-long">' + esc(a.estado_txt) + '</span><span class="st-curto">' + esc(curto) + '</span></span></span>' +
        '<span class="agente-tarefa">' + esc(a.tarefa) + '</span></li>';
    }).join('');
    if (ja.agentes !== html) setHTML(el.agentesLista, html);
    ja.agentes = html;
  }

  /* ------------------------------------------------------------ render: fila */
  function renderFila(est, ja) {
    var f = est.fila || [];
    if (!f.length) {
      setHTML(el.filaItens, '<li class="fila-vazia">' + (est.quiz.restantes === 0 ? 'Fila vazia: todas as perguntas foram geradas.' : 'Nenhuma pergunta pendente.') + '</li>');
      return;
    }
    var html = f.map(function (p) {
      return '<li class="fila-item" style="--c:' + corHex(p.cor) + '" title="' + esc('#' + p.rotulo_num + ' · ' + p.cat_label + ' · ' + p.texto) + '">' +
        '<b class="fila-num">' + esc(p.rotulo_num) + '</b><span class="fila-ponto"></span><span class="fila-q">' + esc(p.texto) + '</span></li>';
    }).join('');
    if (ja.fila !== html) setHTML(el.filaItens, html);
    ja.fila = html;
    setText(el.filaNota, 'ordem de geração · ' + est.quiz.restantes + ' restantes');
  }

  /* ------------------------------------------------------------ render principal */
  function render() {
    renderConexao();
    var est = S.estado;
    if (!est) return;
    var ja = render._ja || (render._ja = {});
    renderFalas(est.falas || {}, ja);
    renderQuiz(est.quiz || {}, ja);
    renderAgora(est, ja);
    renderRitmo(est, ja);
    renderHistorico(est, ja);
    renderAgentes(est, ja);
    renderFila(est, ja);
    el.app.dataset.lote = (est.lote && est.lote.estado) || '';
    ajustarDensidade();
  }

  /* ------------------------------------------------------------ encaixe sem rolagem */
  var ajusteTimer = null;
  function haRolagem() {
    var doc = document.scrollingElement || document.documentElement;
    if (doc.scrollHeight > window.innerHeight + 1) return true;
    if (doc.scrollWidth > window.innerWidth + 1) return true;
    var app = el.app;
    if (app.scrollHeight > app.clientHeight + 1) return true;
    // verifica cortes internos dos painéis com overflow hidden
    var lista = el.histLista;
    if (lista && lista.scrollHeight > lista.clientHeight + 1) return true;
    var ags = el.agentesLista;
    if (ags && ags.scrollHeight > ags.clientHeight + 1) return true;
    var fila = el.filaItens;
    if (fila && fila.scrollHeight > fila.clientHeight + 1) return true;
    var vozes = el.vozes;
    if (vozes && vozes.scrollHeight > vozes.clientHeight + 1 && vozes.offsetParent) return true;
    return false;
  }
  function ajustarDensidade() {
    var mobile = window.matchMedia('(max-width: 760px)').matches;
    var d = 0;
    var maxD = mobile ? 2 : 3;
    el.app.dataset.dens = '';
    // no máximo 3 passos; em telas normais nem chega a 1
    while (d < maxD && haRolagem()) {
      d++;
      el.app.dataset.dens = String(d);
    }
    render._dens = d;
  }
  function agendarAjuste() {
    if (ajusteTimer) clearTimeout(ajusteTimer);
    ajusteTimer = setTimeout(function () { ajustarDensidade(); if (S.estado) renderRitmo(S.estado, {}); }, 90);
  }

  /* ------------------------------------------------------------ tick por segundo */
  function tick() {
    if (S.estado) {
      renderConexao();
      // cronômetro da pergunta atual
      var q = S.estado.agora, lote = S.estado.lote || {};
      if (q && lote.estado === 'gerando') {
        var decorrido = (q.decorrido_s || 0) + idadeEstado();
        var esperado = q.esperado_s || 105;
        var b = $('agora-decorrido'); if (b) b.textContent = fmtMMSS(decorrido);
        var barra = el.barraAgora;
        if (barra) barra.style.width = Math.min(97, Math.max(2, (decorrido / esperado) * 100)).toFixed(1) + '%';
      }
      // ETA regressiva
      var eta = S.estado.eta || {};
      var restaSeg = Math.max(0, eta.ts - servidorAgora());
      setText(el.etaResta, eta.concluido ? '0 min restantes' : fmtMMSS_H(restaSeg) + ' restantes');
      // se ficou muito tempo sem atualizar, sinaliza
      if (S.fonte === 'vivo' && idadeEstado() > 25 && S.falhasVivo === 0) {
        renderConexao();
      }
    } else {
      renderConexao();
    }
  }

  /* ------------------------------------------------------------ boot */
  function iniciar() {
    renderConexao();
    // 1) tenta ao vivo se já conhece um túnel; 2) senão vai para o gist (reserva) que informa o túnel atual
    if (S.tunel) {
      ciclo();
    } else {
      S.consultando = true;
      tentarFonte(GIST, 'reserva', 9000).then(function () {
        if (S.estado && S.estado.tunel) {
          S.tunel = S.estado.tunel;
          S.consultando = false;
          // tenta já o túnel para pegar dados frescos
          tentarFonte(S.tunel + '/estado.json', 'vivo', 6000).then(function () {
            S.ultimoOkEm = Date.now();
            agendar(INTERVALO_VIVO);
          }).catch(function () {
            S.falhasVivo = 0;
            agendar(INTERVALO_RESERVA);
          });
        } else {
          S.consultando = false;
          S.ultimoOkEm = Date.now();
          agendar(INTERVALO_RESERVA);
        }
      }).catch(function () {
        S.consultando = false;
        lerSnapshotLocal().catch(function () { }).then(function () { agendar(INTERVALO_OFFLINE); });
      });
    }
    S.timerTick = setInterval(tick, 1000);
    window.addEventListener('resize', function () { agendarAjuste(); if (S.estado) renderRitmo(S.estado, {}); });
    window.addEventListener('orientationchange', function () { setTimeout(agendarAjuste, 250); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(agendarAjuste);
    // ao voltar para a aba, atualiza na hora
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && !S.consultando) {
        if (S.timerPoll) clearTimeout(S.timerPoll);
        ciclo();
      }
    });
    setInterval(function () { if (S.estado) ajustarDensidade(); }, 15000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
