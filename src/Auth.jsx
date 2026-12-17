import { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import "./Auth.css";

export default function Auth() {
  // O parâmetro na ligação permite mostrar a recuperação de palavra-passe
  // antes de o Supabase terminar de validar a sessão.
  // Guarda a informação do link mesmo que o Supabase limpe o endereço.
  const [linkRecuperacao] = useState(() => {
    const parametros = new URLSearchParams(window.location.search);
    const fragmento = new URLSearchParams(window.location.hash.slice(1));
    return (
      parametros.get("recuperar") === "1" ||
      parametros.get("type") === "recovery" ||
      fragmento.get("type") === "recovery"
    );
  });

  const [modo, setModo] = useState(
    linkRecuperacao ? "nova-palavra-passe" : "entrar"
  );
  const [email, setEmail] = useState("");
  const [palavraPasse, setPalavraPasse] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [utilizador, setUtilizador] = useState(undefined);
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");
  const [linkInvalido, setLinkInvalido] = useState(false);
  const [aEnviar, setAEnviar] = useState(false);

  useEffect(() => {
    let ativo = true;

    const parametros = new URLSearchParams(window.location.search);
    const fragmento = new URLSearchParams(window.location.hash.slice(1));
    const erroNoLink =
      parametros.get("error_code") || fragmento.get("error_code");

    if (erroNoLink) {
      setLinkInvalido(true);
      setErro("Esta ligação expirou ou já foi utilizada. Pede uma nova.");
    }

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!ativo) return;
        if (error) setErro("Não foi possível consultar a sessão.");
        setUtilizador(data?.session?.user ?? null);
      })
      .catch(() => {
        if (!ativo) return;
        setUtilizador(null);
        setErro("Não foi possível consultar a sessão.");
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((evento, sessao) => {
      if (!ativo) return;
      setUtilizador(sessao?.user ?? null);

      if (evento === "PASSWORD_RECOVERY") {
        setModo("nova-palavra-passe");
        if (!erroNoLink) setErro("");
      }
    });

    return () => {
      ativo = false;
      subscription.unsubscribe();
    };
  }, []);

  // O redirecionamento só acontece depois de um login ou registo intencional.
  // Assim, uma sessão de recuperação não é confundida com um login normal.

  function mudarModo(novoModo) {
    setModo(novoModo);
    setMensagem("");
    setErro("");
    setPalavraPasse("");
    setConfirmacao("");
  }

  async function enviar(evento) {
    evento.preventDefault();
    if (aEnviar) return;
    setMensagem("");
    setErro("");

    if (modo !== "recuperar" && palavraPasse.length < 10) {
      setErro("A palavra-passe deve ter pelo menos 10 caracteres.");
      return;
    }

    if (modo === "registar" && palavraPasse !== confirmacao) {
      setErro("As palavras-passe não coincidem.");
      return;
    }

    setAEnviar(true);
    try {
      if (modo === "recuperar") {
        const { error } = await supabase.auth.resetPasswordForEmail(
          email.trim(),
          {
            redirectTo: `${window.location.origin}/auth-test?recuperar=1`,
          }
        );
        if (error) throw error;

        setMensagem(
          "Se existir uma conta com este email, receberás uma ligação para escolher uma nova palavra-passe. Verifica também o spam."
        );
      } else if (modo === "registar") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password: palavraPasse,
          options: {
            emailRedirectTo: `${window.location.origin}/auth-test`,
          },
        });
        if (error) throw error;

        setPalavraPasse("");
        setConfirmacao("");
        if (data.session) {
          setUtilizador(data.session.user);
          window.location.replace("/");
        } else {
          setMensagem(
            "Pedido recebido. Consulta o teu email para confirmar a conta. Depois, inicia sessão."
          );
        }
      } else if (modo === "entrar") {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password: palavraPasse,
        });
        if (error) throw error;
        setUtilizador(data.user);
        setPalavraPasse("");
        window.location.replace("/");
      }
    } catch (falha) {
      setErro(falha.message || "Ocorreu um erro. Tenta novamente.");
    } finally {
      setAEnviar(false);
    }
  }

  async function guardarNovaPalavraPasse(evento) {
    evento.preventDefault();
    if (aEnviar) return;
    setErro("");
    setMensagem("");

    if (!utilizador || linkInvalido) {
      setErro("A ligação já não é válida. Pede um novo email de recuperação.");
      return;
    }
    if (palavraPasse.length < 10) {
      setErro("A nova palavra-passe deve ter pelo menos 10 caracteres.");
      return;
    }
    if (palavraPasse !== confirmacao) {
      setErro("As palavras-passe não coincidem.");
      return;
    }

    setAEnviar(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: palavraPasse,
      });
      if (error) throw error;

      // Depois da mudança, pedimos um login novo com a palavra-passe escolhida.
      await supabase.auth.signOut();
      window.history.replaceState({}, "", "/auth-test");
      setUtilizador(null);
      setModo("entrar");
      setPalavraPasse("");
      setConfirmacao("");
      setMensagem("Palavra-passe alterada! Já podes entrar com a nova.");
    } catch (falha) {
      setErro(falha.message || "Não foi possível alterar a palavra-passe.");
    } finally {
      setAEnviar(false);
    }
  }

  async function sair() {
    setErro("");
    const { error } = await supabase.auth.signOut();
    if (error) setErro(error.message);
    else setUtilizador(null);
  }

  async function pedirOutroLink() {
    if (utilizador) await supabase.auth.signOut();
    window.history.replaceState({}, "", "/auth-test");
    setLinkInvalido(false);
    setUtilizador(null);
    mudarModo("recuperar");
  }

  return (
    <main className="auth-pagina">
      <section className="auth-cartao">
        <div className="auth-marca">CF</div>
        <p className="auth-sobretitulo">BY CHRISTINA · GESTOR DE ENCOMENDAS</p>

        {utilizador === undefined ? (
          <p>A verificar a sessão...</p>
        ) : modo === "nova-palavra-passe" ? (
          <>
            <h1>Escolher nova palavra-passe</h1>
            <p className="auth-descricao">
              Escolhe uma nova palavra-passe para a tua conta.
            </p>

            {utilizador && !linkInvalido ? (
              <form className="auth-formulario" onSubmit={guardarNovaPalavraPasse}>
                <label htmlFor="auth-password">Nova palavra-passe</label>
                <input
                  id="auth-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={10}
                  value={palavraPasse}
                  onChange={(e) => setPalavraPasse(e.target.value)}
                  required
                />

                <label htmlFor="auth-confirmacao">Confirmar nova palavra-passe</label>
                <input
                  id="auth-confirmacao"
                  type="password"
                  autoComplete="new-password"
                  minLength={10}
                  value={confirmacao}
                  onChange={(e) => setConfirmacao(e.target.value)}
                  required
                />

                {erro && <p className="auth-erro" role="alert">{erro}</p>}
                <button className="auth-botao" type="submit" disabled={aEnviar}>
                  {aEnviar ? "A guardar..." : "Guardar nova palavra-passe"}
                </button>
              </form>
            ) : (
              <p className="auth-erro" role="alert">
                {erro || "Esta ligação não está válida ou já expirou."}
              </p>
            )}

            <button
              type="button"
              className="auth-alternar"
              onClick={pedirOutroLink}
            >
              Pedir outro email de recuperação
            </button>
          </>
        ) : utilizador ? (
          <>
            <h1>Bem-vinda!</h1>
            <p className="auth-descricao">Sessão iniciada com {utilizador.email}.</p>
            <p className="auth-aviso">
              As tuas encomendas e metas mensais ficam guardadas na tua conta,
              para que possas acompanhar tudo onde quer que estejas.
            </p>
            {erro && <p className="auth-erro" role="alert">{erro}</p>}
            <button
              type="button"
              className="auth-botao"
              onClick={() => window.location.replace("/")}
            >
              Abrir Gestor de Encomendas
            </button>
            <button type="button" className="auth-alternar" onClick={sair}>
              Terminar sessão
            </button>
          </>
        ) : (
          <>
            <h1>
              {modo === "entrar"
                ? "Entrar na minha conta"
                : modo === "registar"
                  ? "Criar conta"
                  : "Recuperar palavra-passe"}
            </h1>
            <p className="auth-descricao">
              {modo === "entrar"
                ? "Entra com o teu email e palavra-passe."
                : modo === "registar"
                  ? "Cria a tua conta no gestor de encomendas."
                  : "Indica o teu email e enviamos uma ligação para escolheres uma nova palavra-passe."}
            </p>

            <form className="auth-formulario" onSubmit={enviar}>
              <label htmlFor="auth-email">Email</label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />

              {modo !== "recuperar" && (
                <>
                  <label htmlFor="auth-password">Palavra-passe</label>
                  <input
                    id="auth-password"
                    type="password"
                    autoComplete={modo === "registar" ? "new-password" : "current-password"}
                    minLength={10}
                    value={palavraPasse}
                    onChange={(e) => setPalavraPasse(e.target.value)}
                    required
                  />

                  {modo === "registar" && (
                    <>
                      <label htmlFor="auth-confirmacao">Confirmar palavra-passe</label>
                      <input
                        id="auth-confirmacao"
                        type="password"
                        autoComplete="new-password"
                        minLength={10}
                        value={confirmacao}
                        onChange={(e) => setConfirmacao(e.target.value)}
                        required
                      />
                    </>
                  )}
                </>
              )}

              {erro && <p className="auth-erro" role="alert">{erro}</p>}
              {mensagem && <p className="auth-sucesso" role="status">{mensagem}</p>}

              <button className="auth-botao" type="submit" disabled={aEnviar}>
                {aEnviar
                  ? "A processar..."
                  : modo === "entrar"
                    ? "Entrar"
                    : modo === "registar"
                      ? "Criar conta"
                      : "Enviar ligação de recuperação"}
              </button>
            </form>

            {modo === "entrar" ? (
              <>
                <button
                  type="button"
                  className="auth-alternar"
                  onClick={() => mudarModo("recuperar")}
                >
                  Esqueci-me da palavra-passe
                </button>
                <button
                  type="button"
                  className="auth-alternar"
                  onClick={() => mudarModo("registar")}
                >
                  Ainda não tens conta? Regista-te
                </button>
              </>
            ) : (
              <button
                type="button"
                className="auth-alternar"
                onClick={() => mudarModo("entrar")}
              >
                Voltar ao login
              </button>
            )}
          </>
        )}
      </section>
    </main>
  );
}
