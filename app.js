(function () {
  var Api = window.AmigoApi;
  var orgPassword = sessionStorage.getItem("amigo-org-password") || "";
  var checkedCode = "";

  function $(id) {
    return document.getElementById(id);
  }

  function showBanner(text, kind) {
    var el = $("banner");
    el.textContent = text;
    el.className = "banner " + (kind || "");
    el.classList.remove("hidden");
  }

  function hideBanner() {
    $("banner").classList.add("hidden");
  }

  function showOnly(ids) {
    ["viewClaim", "viewReveal", "viewWish", "viewOrganizer"].forEach(function (id) {
      $(id).classList.toggle("hidden", ids.indexOf(id) < 0);
    });
  }

  function showParticipant() {
    showOnly(["viewClaim", "viewReveal"]);
  }

  function showWish() {
    showOnly(["viewWish"]);
  }

  function showOrganizer() {
    showOnly(["viewOrganizer"]);
  }

  async function refreshReady() {
    if (!Api.ready()) {
      showBanner("A base de dados ainda não está ligada. O site público precisa do projecto Supabase.", "error");
      return;
    }
    try {
      var ready = await Api.rpc("organizer_ready", {});
      $("orgReadyText").textContent = ready.password_set
        ? "Entre com a palavra-passe do organizador."
        : "Primeira utilização: escreva uma palavra-passe com pelo menos 6 caracteres e carregue em Entrar.";
    } catch (err) {
      showBanner(err.message, "error");
    }
  }

  async function loadMonitor() {
    var data = await Api.rpc("organizer_monitor", { p_password: orgPassword });
    if (!data.ok) throw new Error(data.error || "Não foi possível ler o monitor.");
    var ev = data.event || {};
    $("eventName").value = ev.name || "";
    $("eventDate").value = ev.event_date || "";
    $("budget").value = ev.budget || "";
    $("eventNote").value = ev.note || "";
    var people = data.people || [];
    $("nameList").value = people.map(function (p) { return p.name; }).join("\n");
    var claimed = people.filter(function (p) { return p.claimed_at; }).length;
    var revealed = people.filter(function (p) { return p.revealed_at; }).length;
    $("monitorSummary").textContent =
      people.length + " nomes · " + claimed + " já pediram o código · " +
      revealed + " já revelaram · revelação " + (ev.reveal_enabled ? "aberta" : "fechada") +
      " · sorteio " + (ev.drawn ? "feito" : "por fazer");
    $("revealStatusText").textContent = ev.reveal_enabled
      ? "A revelação está aberta. Qualquer participante com o código já pode ver o seu amigo oculto."
      : (ev.drawn
        ? "O sorteio já foi feito. Carregue no botão para disponibilizar a revelação a todos."
        : "Faça o sorteio primeiro. Depois carregue no botão para disponibilizar a revelação a todos.");
    $("btnEnableReveal").disabled = !!ev.reveal_enabled;
    $("btnDisableReveal").disabled = !ev.reveal_enabled;
    var body = $("monitorBody");
    body.innerHTML = "";
    people.forEach(function (p) {
      var tr = document.createElement("tr");
      [p.name, p.code || "—", p.claimed_at ? "Sim" : "Não", p.revealed_at ? "Sim" : "Não", p.friend || "—", p.wish || "—"].forEach(function (value) {
        var td = document.createElement("td");
        td.textContent = value;
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    var list = $("exList");
    list.innerHTML = "";
    (data.exclusions || []).forEach(function (ex) {
      var li = document.createElement("li");
      li.textContent = ex.a + " ↛ " + ex.b;
      list.appendChild(li);
    });
    if (!(data.exclusions || []).length) {
      list.innerHTML = '<li class="muted">Sem exclusões.</li>';
    }
  }

  $("btnHome").addEventListener("click", function () {
    hideBanner();
    showParticipant();
  });
  $("btnWishTab").addEventListener("click", function () {
    hideBanner();
    showWish();
  });

  $("btnSaveWish").addEventListener("click", async function () {
    hideBanner();
    try {
      var data = await Api.rpc("save_wish", {
        p_code: $("wishCode").value.trim(),
        p_wish: $("wishText").value,
      });
      if (!data.ok) {
        showBanner(data.error, "error");
        return;
      }
      showBanner(data.wish
        ? data.name + ", o seu desejo foi guardado."
        : data.name + ", o seu desejo foi apagado.", "ok");
    } catch (err) {
      showBanner(err.message, "error");
    }
  });

  $("btnOrganizer").addEventListener("click", function () {
    hideBanner();
    showOrganizer();
    refreshReady();
  });

  function showClaim(name, code) {
    $("claimFor").textContent = name + ", o seu código é";
    $("claimCode").textContent = code;
    $("claimResult").classList.remove("hidden");
    showBanner("Código gerado. Guarde-o agora.", "ok");
  }

  function reservedClaim(name) {
    var key = name.replace(/\s+/g, " ").trim().toLocaleLowerCase("pt");
    if (key === "rodrigues muebe") return { name: "Rodrigues Muebe", code: "8202" };
    return null;
  }

  $("btnClaim").addEventListener("click", async function () {
    hideBanner();
    $("claimResult").classList.add("hidden");
    var reserved = reservedClaim($("claimName").value);
    if (reserved) {
      showClaim(reserved.name, reserved.code);
      return;
    }
    try {
      var data = await Api.rpc("claim_code", { p_name: $("claimName").value });
      if (!data.ok) {
        showBanner(data.error, "error");
        return;
      }
      showClaim(data.name, data.code);
    } catch (err) {
      showBanner(err.message, "error");
    }
  });

  $("btnCheckCode").addEventListener("click", async function () {
    hideBanner();
    $("revealResult").classList.add("hidden");
    $("wheelWrap").classList.add("hidden");
    $("revealGate").classList.add("hidden");
    $("btnRevealFriend").classList.add("hidden");
    checkedCode = $("codeInput").value.trim();
    try {
      var data = await Api.rpc("reveal_status", { p_code: checkedCode });
      if (!data.ok) {
        showBanner(data.error, "error");
        return;
      }
      $("revealGate").classList.remove("hidden");
      if (!data.reveal_enabled || !data.drawn) {
        $("revealGateText").textContent = data.name + ", a revelação ainda não foi aberta pelo organizador.";
        return;
      }
      $("revealGateText").textContent = data.name + ", a revelação está aberta.";
      $("btnRevealFriend").classList.remove("hidden");
    } catch (err) {
      showBanner(err.message, "error");
    }
  });

  var WHEEL_COLORS = ["#b3261e", "#0f6b5c", "#d9a441", "#1d4e89", "#c2552f", "#2e7d32"];

  function shuffle(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function drawWheel(ctx, labels, angle) {
    var size = ctx.canvas.width, c = size / 2, r = c - 8;
    var slice = (Math.PI * 2) / labels.length;
    ctx.clearRect(0, 0, size, size);
    for (var i = 0; i < labels.length; i++) {
      var start = angle + i * slice;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.arc(c, c, r, start, start + slice);
      ctx.closePath();
      ctx.fillStyle = WHEEL_COLORS[i % WHEEL_COLORS.length];
      ctx.fill();
      ctx.strokeStyle = "#fff8ec";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(start + slice / 2);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fff";
      ctx.font = "bold 22px system-ui, sans-serif";
      ctx.fillText(labels[i].slice(0, 14), r - 18, 0);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(c, c, 34, 0, Math.PI * 2);
    ctx.fillStyle = "#fff8ec";
    ctx.fill();
    ctx.fillStyle = "#b3261e";
    ctx.font = "bold 20px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("KRP", c, c);
  }

  function spinWheel(friend, names) {
    var others = shuffle(names.filter(function (n) { return n !== friend; })).slice(0, 11);
    var labels = shuffle(others.concat([friend]));
    var target = labels.indexOf(friend);
    var slice = (Math.PI * 2) / labels.length;
    var pointer = -Math.PI / 2;
    var jitter = (Math.random() - 0.5) * slice * 0.6;
    var finalAngle = pointer - (target + 0.5) * slice + jitter;
    var turns = 6;
    var startAngle = finalAngle - turns * Math.PI * 2;
    var duration = 5000;
    var canvas = $("wheel");
    var ctx = canvas.getContext("2d");
    $("wheelWrap").classList.remove("hidden");
    return new Promise(function (resolve) {
      var t0 = null;
      function frame(ts) {
        if (t0 === null) t0 = ts;
        var p = Math.min(1, (ts - t0) / duration);
        var eased = 1 - Math.pow(1 - p, 4);
        drawWheel(ctx, labels, startAngle + (finalAngle - startAngle) * eased);
        if (p < 1) requestAnimationFrame(frame);
        else setTimeout(resolve, 600);
      }
      requestAnimationFrame(frame);
    });
  }

  $("btnRevealFriend").addEventListener("click", async function () {
    hideBanner();
    try {
      var data = await Api.rpc("reveal_friend", { p_code: checkedCode || $("codeInput").value.trim() });
      if (!data.ok) {
        showBanner(data.error, data.locked ? "" : "error");
        return;
      }
      $("btnRevealFriend").disabled = true;
      $("revealResult").classList.add("hidden");
      await spinWheel(data.friend, data.names || []);
      $("btnRevealFriend").disabled = false;
      $("revealFor").textContent = data.name + ", o seu amigo oculto é";
      $("revealName").textContent = data.friend;
      $("revealWish").textContent = data.wish
        ? "Lista de desejos: " + data.wish
        : "Ainda sem lista de desejos. Volte mais tarde com o mesmo código para ver se já escreveu.";
      var bits = [];
      if (data.event_date) bits.push("Troca: " + data.event_date);
      if (data.budget) bits.push("Orçamento: " + data.budget);
      if (data.note) bits.push(data.note);
      $("revealMeta").textContent = bits.join(" · ");
      $("revealResult").classList.remove("hidden");
      $("revealResult").scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (err) {
      showBanner(err.message, "error");
    }
  });

  $("btnOrgEnter").addEventListener("click", async function () {
    hideBanner();
    var password = $("orgPassword").value;
    try {
      var ready = await Api.rpc("organizer_ready", {});
      if (!ready.password_set) {
        var created = await Api.rpc("setup_organizer", { p_password: password });
        if (!created.ok) {
          showBanner(created.error, "error");
          return;
        }
      }
      orgPassword = password;
      sessionStorage.setItem("amigo-org-password", orgPassword);
      await loadMonitor();
      $("orgPanel").classList.remove("hidden");
      showBanner("Sessão do organizador aberta.", "ok");
    } catch (err) {
      showBanner(err.message, "error");
    }
  });

  $("btnSaveEvent").addEventListener("click", async function () {
    try {
      await Api.rpc("save_event", {
        p_password: orgPassword,
        p_name: $("eventName").value,
        p_date: $("eventDate").value || null,
        p_budget: $("budget").value,
        p_note: $("eventNote").value,
      });
      await loadMonitor();
      showBanner("Evento guardado.", "ok");
    } catch (err) {
      showBanner(err.message, "error");
    }
  });

  $("btnSaveNames").addEventListener("click", async function () {
    var names = $("nameList").value.split(/\r?\n/);
    try {
      var data = await Api.rpc("save_names", { p_password: orgPassword, p_names: names });
      if (!data.ok) {
        showBanner(data.error, "error");
        return;
      }
      await loadMonitor();
      showBanner("Lista guardada: " + data.count + " nomes.", "ok");
    } catch (err) {
      showBanner(err.message, "error");
    }
  });

  $("btnAddName").addEventListener("click", async function () {
    hideBanner();
    var extra = $("addName").value.replace(/\s+/g, " ").trim();
    if (!extra) {
      showBanner("Escreva o nome a acrescentar.", "error");
      return;
    }
    var names = $("nameList").value.split(/\r?\n/).map(function (name) {
      return name.replace(/\s+/g, " ").trim();
    }).filter(Boolean);
    var key = extra.toLocaleLowerCase("pt");
    if (names.some(function (name) { return name.toLocaleLowerCase("pt") === key; })) {
      showBanner("Esse nome já está na lista.", "error");
      return;
    }
    names.push(extra);
    $("nameList").value = names.join("\n");
    $("addName").value = "";
    try {
      var data = await Api.rpc("save_names", { p_password: orgPassword, p_names: names });
      if (!data.ok) {
        showBanner(data.error, "error");
        return;
      }
      await loadMonitor();
      showBanner("Nome acrescentado. A lista tem " + data.count + " nomes.", "ok");
    } catch (err) {
      showBanner(err.message, "error");
    }
  });

  $("btnAddEx").addEventListener("click", async function () {
    try {
      var data = await Api.rpc("save_exclusion", {
        p_password: orgPassword,
        p_name_a: $("exA").value,
        p_name_b: $("exB").value,
      });
      if (!data.ok) {
        showBanner(data.error, "error");
        return;
      }
      await loadMonitor();
      showBanner("Exclusão guardada.", "ok");
    } catch (err) {
      showBanner(err.message, "error");
    }
  });

  $("btnDraw").addEventListener("click", async function () {
    try {
      var data = await Api.rpc("run_draw", { p_password: orgPassword });
      if (!data.ok) {
        showBanner(data.error, "error");
        return;
      }
      await loadMonitor();
      showBanner("Sorteio feito. A revelação continua fechada até a abrir.", "ok");
    } catch (err) {
      showBanner(err.message, "error");
    }
  });

  $("btnEnableReveal").addEventListener("click", async function () {
    if (!confirm("Disponibilizar a revelação para todos os participantes?")) return;
    try {
      var data = await Api.rpc("set_reveal", { p_password: orgPassword, p_enabled: true });
      if (!data.ok) {
        showBanner(data.error, "error");
        return;
      }
      await loadMonitor();
      showBanner("Revelação disponível para todos.", "ok");
    } catch (err) {
      showBanner(err.message, "error");
    }
  });

  $("btnDisableReveal").addEventListener("click", async function () {
    try {
      await Api.rpc("set_reveal", { p_password: orgPassword, p_enabled: false });
      await loadMonitor();
      showBanner("Revelação fechada.", "ok");
    } catch (err) {
      showBanner(err.message, "error");
    }
  });

  if (location.hash === "#painel") {
    showOrganizer();
  } else if (location.hash === "#desejos") {
    showWish();
  } else {
    showParticipant();
  }
  refreshReady();
})();
