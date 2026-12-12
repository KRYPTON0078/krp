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

  $("btnClaim").addEventListener("click", async function () {
    hideBanner();
    $("claimResult").classList.add("hidden");
    try {
      var data = await Api.rpc("claim_code", { p_name: $("claimName").value });
      if (!data.ok) {
        showBanner(data.error, "error");
        return;
      }
      $("claimFor").textContent = data.name + ", o seu código é";
      $("claimCode").textContent = data.code;
      $("claimResult").classList.remove("hidden");
      showBanner("Código gerado. Guarde-o agora.", "ok");
    } catch (err) {
      showBanner(err.message, "error");
    }
  });

  $("btnCheckCode").addEventListener("click", async function () {
    hideBanner();
    $("revealResult").classList.add("hidden");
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

  $("btnRevealFriend").addEventListener("click", async function () {
    hideBanner();
    try {
      var data = await Api.rpc("reveal_friend", { p_code: checkedCode || $("codeInput").value.trim() });
      if (!data.ok) {
        showBanner(data.error, data.locked ? "" : "error");
        return;
      }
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
    try {
      var data = await Api.rpc("set_reveal", { p_password: orgPassword, p_enabled: true });
      if (!data.ok) {
        showBanner(data.error, "error");
        return;
      }
      await loadMonitor();
      showBanner("Revelação aberta.", "ok");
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
