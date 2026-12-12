# Amigo Oculto

Site público para o sorteio de Natal. Cada pessoa escreve o nome, recebe um código de 4 dígitos, e só vê o amigo oculto quando o organizador abre a revelação.

Site: https://krypton0078.github.io/krp/

## Duas fases

1. O organizador cola a lista oficial de nomes. Não há limite de 45 pessoas.
2. Cada participante abre o site, escreve o nome e recebe o código uma só vez.
3. O organizador vê no monitor quem já pediu o código. Os mesmos dados ficam no painel do Supabase, incluindo os códigos.
4. O organizador faz o sorteio e, mais tarde, abre a revelação.
5. O participante introduz o código e carrega em **Revelar o meu amigo oculto**.

## Supabase

1. Crie um projecto no Supabase.
2. No SQL Editor, execute `sql/schema.sql`.
3. Em Project Settings → API, copie o URL e a chave `anon` para `config.js`.
4. Não publique a chave `service_role`.
5. Na primeira visita, abra **Organizador** e defina a palavra-passe.

O Table Editor do Supabase mostra nomes, códigos, quem pediu o código e quem revelou.

## Abrir localmente

```bash
cd amigo-oculto
python -m http.server 8080
```

## Testes

```bash
node --test tests/draw.test.mjs
```

## Fotografia

Fundo: [Africa's longest suspension bridge](https://commons.wikimedia.org/wiki/File:Africa%27s_longest_suspension_bridge.jpg), de Julia Grahl, licença [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Redimensionada.

