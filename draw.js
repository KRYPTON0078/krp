(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.AmigoOcultoDraw = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  function normalizeName(name) {
    return String(name || "")
      .trim()
      .replace(/\s+/g, " ");
  }

  function pairKey(a, b) {
    return a < b ? a + "::" + b : b + "::" + a;
  }

  function randomInt(max) {
    if (typeof crypto !== "undefined" && crypto.getRandomValues) {
      var buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0] % max;
    }
    return Math.floor(Math.random() * max);
  }

  function shuffle(list, random) {
    var arr = list.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = random ? Math.floor(random() * (i + 1)) : randomInt(i + 1);
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function isForbidden(giverId, receiverId, exclusions) {
    if (giverId === receiverId) return true;
    for (var i = 0; i < exclusions.length; i++) {
      var pair = exclusions[i];
      if (
        (pair.a === giverId && pair.b === receiverId) ||
        (pair.a === receiverId && pair.b === giverId)
      ) {
        return true;
      }
    }
    return false;
  }

  function countPossible(giverId, people, exclusions) {
    var n = 0;
    for (var i = 0; i < people.length; i++) {
      if (!isForbidden(giverId, people[i].id, exclusions)) n++;
    }
    return n;
  }

  function findAssignment(people, exclusions, random, attempts) {
    var ids = people.map(function (p) {
      return p.id;
    });
    var limit = attempts || 4000;
    for (var t = 0; t < limit; t++) {
      var receivers = shuffle(ids, random);
      var ok = true;
      for (var i = 0; i < ids.length; i++) {
        if (isForbidden(ids[i], receivers[i], exclusions)) {
          ok = false;
          break;
        }
      }
      if (ok) {
        var mapping = {};
        for (var k = 0; k < ids.length; k++) mapping[ids[k]] = receivers[k];
        return mapping;
      }
    }
    return null;
  }

  function validateParticipants(people) {
    if (!people || people.length < 3) {
      return "São precisas pelo menos 3 pessoas para o sorteio.";
    }
    var seen = {};
    for (var i = 0; i < people.length; i++) {
      var name = normalizeName(people[i].name);
      if (!name) return "Todos os participantes precisam de um nome.";
      var key = name.toLowerCase();
      if (seen[key]) return "Há nomes repetidos: " + name + ".";
      seen[key] = true;
    }
    return null;
  }

  function draw(people, exclusions, random) {
    var error = validateParticipants(people);
    if (error) return { ok: false, error: error };

    var rules = exclusions || [];
    for (var i = 0; i < people.length; i++) {
      if (countPossible(people[i].id, people, rules) === 0) {
        return {
          ok: false,
          error:
            people[i].name +
            " não tem ninguém disponível depois das restrições. Remova uma exclusão.",
        };
      }
    }

    var mapping = findAssignment(people, rules, random);
    if (!mapping) {
      return {
        ok: false,
        error:
          "Não foi possível fazer um sorteio justo com estas restrições. Tire alguma exclusão e tente de novo.",
      };
    }
    return { ok: true, mapping: mapping };
  }

  function isOrdinaryCode(code) {
    if (!/^\d{4}$/.test(code)) return true;
    if (Number(code) < 1000) return true;
    var d = code.split("").map(Number);
    var same = d[0] === d[1] && d[1] === d[2] && d[2] === d[3];
    var up = d[1] === d[0] + 1 && d[2] === d[1] + 1 && d[3] === d[2] + 1;
    var down = d[1] === d[0] - 1 && d[2] === d[1] - 1 && d[3] === d[2] - 1;
    return same || up || down;
  }

  function makePin(existing) {
    var used = existing || {};
    for (var i = 0; i < 500; i++) {
      var pin = String(1000 + randomInt(9000));
      if (!used[pin] && !isOrdinaryCode(pin)) return pin;
    }
    throw new Error("Não foi possível gerar PIN único.");
  }

  return {
    normalizeName: normalizeName,
    pairKey: pairKey,
    draw: draw,
    makePin: makePin,
    isOrdinaryCode: isOrdinaryCode,
    validateParticipants: validateParticipants,
    isForbidden: isForbidden,
  };
});
