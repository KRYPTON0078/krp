(function () {
  function cfg() {
    return window.AMIGO_CONFIG || {};
  }

  function ready() {
    var c = cfg();
    return Boolean(c.supabaseUrl && c.supabaseAnonKey);
  }

  async function rpc(name, body) {
    var c = cfg();
    if (!ready()) {
      throw new Error("A base de dados ainda não está ligada.");
    }
    var res = await fetch(c.supabaseUrl.replace(/\/$/, "") + "/rest/v1/rpc/" + name, {
      method: "POST",
      headers: {
        apikey: c.supabaseAnonKey,
        Authorization: "Bearer " + c.supabaseAnonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body || {}),
    });
    var text = await res.text();
    var data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (e) {
      data = { ok: false, error: text };
    }
    if (!res.ok) {
      var message = (data && (data.message || data.error || data.hint)) || "Pedido falhou.";
      throw new Error(message);
    }
    return data;
  }

  window.AmigoApi = {
    ready: ready,
    rpc: rpc,
  };
})();
