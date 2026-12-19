import { useState, useEffect, useRef } from "react";
import "./App.css";
import { supabase } from "./supabaseClient";

// Estes dados antigos nunca são apagados nem enviados automaticamente.
const CHAVE = "gestor-encomendas-v1";
const COLUNAS = "id, produto, valor, pontos, data, estado";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizarEncomenda(item) {
  return {
    id: item.id,
    produto: item.produto,
    valor: Number(item.valor),
    pontos: Number(item.pontos),
    data: item.data || "",
    estado: item.estado,
  };
}

function encomendaValida(item) {
  return (
    item && typeof item === "object" &&
    typeof item.produto === "string" && item.produto.trim().length > 0 &&
    Number.isFinite(Number(item.valor)) && Number(item.valor) >= 0 &&
    Number.isInteger(Number(item.pontos)) && Number(item.pontos) >= 0 &&
    (item.data == null || item.data === "" ||
      (typeof item.data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.data))) &&
    ["Pendente", "Entregue"].includes(item.estado)
  );
}

function linhaParaGuardar(item, id, utilizadorId) {
  return {
    id,
    user_id: utilizadorId,
    produto: item.produto.trim(),
    valor: Number(item.valor),
    pontos: Number(item.pontos),
    data: item.data || null,
    estado: item.estado,
  };
}

// Carrega também contas com mais de 1000 encomendas (paginação da API).
async function consultarEncomendas() {
  const todas = [];
  const tamanhoPagina = 500;
  for (let inicio = 0; ; inicio += tamanhoPagina) {
    const { data, error } = await supabase
      .from("encomendas")
      .select(COLUNAS)
      .order("created_at", { ascending: false })
      .range(inicio, inicio + tamanhoPagina - 1);
    if (error) throw error;
    todas.push(...(data || []).map(normalizarEncomenda));
    if (!data || data.length < tamanhoPagina) break;
  }
  return todas;
}

async function inserirPorLotes(linhas) {
  const lote = 100;
  for (let i = 0; i < linhas.length; i += lote) {
    const { error } = await supabase
      .from("encomendas")
      .insert(linhas.slice(i, i + lote));
    if (error) throw error;
  }
}

function lerEncomendas() {
  try {
    const guardadas = JSON.parse(
      localStorage.getItem(CHAVE) || "[]"
    );

    return Array.isArray(guardadas) ? guardadas : [];
  } catch {
    return [];
  }
}

function formatarMoeda(valor) {
  return new Intl.NumberFormat("pt-PT", {
    style: "currency",
    currency: "EUR",
  }).format(valor);
}

function App() {
  const [utilizador, setUtilizador] = useState(null);
  const [sessaoVerificada, setSessaoVerificada] = useState(false);
  const [dadosDaConta, setDadosDaConta] = useState(null);
  const [erroLeitura, setErroLeitura] = useState("");
  const [recarregar, setRecarregar] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [mostrarEliminacao, setMostrarEliminacao] = useState(false);
  const [palavraPasseEliminacao, setPalavraPasseEliminacao] = useState("");
  const [confirmacaoEliminacao, setConfirmacaoEliminacao] = useState("");
  const [erroEliminacao, setErroEliminacao] = useState("");
  const [aEliminarConta, setAEliminarConta] = useState(false);
  const [encomendas, setEncomendas] = useState([]);
  const [produto, setProduto] = useState("");
  const [pesquisa, setPesquisa] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("Todos");
  const [filtroMes, setFiltroMes] = useState("Todos");
  const [valor, setValor] = useState("");
  const [pontos, setPontos] = useState("");
  const [data, setData] = useState("");
  const [idEmEdicao, setIdEmEdicao] = useState(null);
  const [metaPorConta, setMetaPorConta] = useState({
    id: null, mes: null, valor: "300", guardado: null, origem: "predefinida",
  });
  const [metaCarregando, setMetaCarregando] = useState(false);
  const [metaGuardando, setMetaGuardando] = useState(false);
  const [metaErro, setMetaErro] = useState("");
  const [metaAviso, setMetaAviso] = useState("");
  const [recarregarMetas, setRecarregarMetas] = useState(0);
  const ficheiroCopiaRef = useRef(null);
  const contaAtualRef = useRef(null);
  const idConta = utilizador?.id || null;
  contaAtualRef.current = idConta;

  const hoje = new Date();
  const mesAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
  const nomeMes = hoje.toLocaleDateString("pt-PT", { month: "long", year: "numeric" });

  const metaPronta = metaPorConta.id === idConta && metaPorConta.mes === mesAtual;
  const metaMensal = metaPronta ? metaPorConta.valor : "300";
  const metaAlterada = metaPronta && metaMensal !== metaPorConta.guardado;

  function mudarMetaMensal(novoValor) {
    if (!metaPronta || metaGuardando) return;
    setMetaPorConta((anterior) =>
      anterior.id === idConta && anterior.mes === mesAtual
        ? { ...anterior, valor: novoValor }
        : anterior
    );
    setMetaAviso("");
    setMetaErro("");
  }

  async function guardarMetaMensal() {
    if (!idConta || !metaPronta || metaGuardando) return;
    const numero = Number(metaMensal);
    if (!/^\d+$/.test(metaMensal.trim()) || !Number.isInteger(numero) ||
        numero < 1 || numero > 2147483647) {
      setMetaErro("Indica um número inteiro de pontos, superior a zero.");
      return;
    }

    const idAoGuardar = idConta;
    const mesAoGuardar = mesAtual;
    setMetaGuardando(true);
    setMetaErro("");
    setMetaAviso("");
    try {
      const { error } = await supabase
        .from("metas_mensais")
        .upsert({
          user_id: idAoGuardar,
          mes: mesAoGuardar,
          pontos: numero,
          updated_at: new Date().toISOString(),
        }, { onConflict: "user_id,mes" });
      if (error) throw error;
      if (contaAtualRef.current === idAoGuardar) {
        setMetaPorConta((anterior) =>
          anterior.id === idAoGuardar && anterior.mes === mesAoGuardar
            ? { ...anterior, valor: String(numero), guardado: String(numero), origem: "online" }
            : anterior
        );
        setMetaAviso(`Meta de ${nomeMes} guardada na tua conta!`);
      }
    } catch (error) {
      if (contaAtualRef.current === idAoGuardar) {
        setMetaErro(`Não foi possível guardar a meta: ${error.message}`);
      }
    } finally {
      setMetaGuardando(false);
    }
  }

  useEffect(() => {
    let ativo = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_evento, sessao) => {
        if (!ativo) return;
        setUtilizador(sessao?.user || null);
        setSessaoVerificada(true);
      }
    );
    // Verificação inicial da sessão através do servidor de autenticação.
    supabase.auth.getUser().then(({ data, error }) => {
      if (!ativo) return;
      if (!error) setUtilizador(data.user || null);
      setSessaoVerificada(true);
    }).catch(() => {
      if (ativo) setSessaoVerificada(true);
    });
    return () => { ativo = false; subscription.unsubscribe(); };
  }, []);

  // As metas agora são lidas da conta e do mês. Uma meta antiga do navegador
  // só aparece como proposta para sincronização, nunca é enviada automaticamente.
  useEffect(() => {
    let ativo = true;
    setMetaPorConta({
      id: null, mes: null, valor: "300", guardado: null, origem: "predefinida",
    });
    setMetaErro("");
    setMetaAviso("");
    if (!idConta) {
      setMetaCarregando(false);
      return () => { ativo = false; };
    }
    setMetaCarregando(true);

    async function carregarMeta() {
      try {
        const { data, error } = await supabase
          .from("metas_mensais")
          .select("pontos")
          .eq("user_id", idConta)
          .eq("mes", mesAtual)
          .maybeSingle();
        if (error) throw error;
        if (!ativo) return;

        if (data) {
          setMetaPorConta({
            id: idConta, mes: mesAtual,
            valor: String(data.pontos), guardado: String(data.pontos), origem: "online",
          });
          setMetaAviso("Meta carregada da tua conta Supabase.");
        } else {
          const antiga = localStorage.getItem(`meta-mensal-conta-v2-${idConta}`);
          // O formato antigo não guardava o mês. Propômo-lo apenas no
          // primeiro mês de utilização desta versão, para não o repetir em janeiro.
          const chaveMesLegado = `meta-legada-primeiro-mes-v3-${idConta}`;
          let mesDoLegado = localStorage.getItem(chaveMesLegado);
          if (!mesDoLegado) {
            mesDoLegado = mesAtual;
            localStorage.setItem(chaveMesLegado, mesAtual);
          }
          const antigaValida = mesDoLegado === mesAtual && antiga !== null &&
            Number.isInteger(Number(antiga)) && Number(antiga) > 0 &&
            Number(antiga) <= 2147483647;
          setMetaPorConta({
            id: idConta, mes: mesAtual,
            valor: antigaValida ? antiga : "300",
            guardado: null,
            origem: antigaValida ? "navegador" : "predefinida",
          });
          setMetaAviso(antigaValida
            ? "Encontrei uma meta neste navegador. Guarda-a online se for a meta deste mês."
            : "Esta meta ainda não está guardada online.");
        }
      } catch (error) {
        if (ativo) setMetaErro(`Não foi possível carregar a meta: ${error.message}`);
      } finally {
        if (ativo) setMetaCarregando(false);
      }
    }
    carregarMeta();
    return () => { ativo = false; };
  }, [idConta, mesAtual, recarregarMetas]);

  useEffect(() => {
    let ativo = true;
    setEncomendas([]);
    setDadosDaConta(null);
    setErroLeitura("");
    if (!idConta) return () => { ativo = false; };

    consultarEncomendas().then((registos) => {
      if (!ativo) return;
      setEncomendas(registos);
      setDadosDaConta(idConta);
    }).catch((error) => {
      if (ativo) setErroLeitura(error.message || "Não foi possível ler a base de dados.");
    });
    return () => { ativo = false; };
  }, [idConta, recarregar]);

  async function atualizarEncomendas() {
    const idAoIniciar = idConta;
    const registos = await consultarEncomendas();
    if (contaAtualRef.current === idAoIniciar) setEncomendas(registos);
  }

  async function terminarSessao() {
    if (ocupado) return;
    const { error } = await supabase.auth.signOut();
    if (error) {
      alert(`Não foi possível terminar sessão: ${error.message}`);
      return;
    }
    window.location.assign("/auth-test");
  }

  // A eliminação só é permitida depois de nova verificação da palavra-passe
  // no SERVIDOR, dentro da Edge Function "eliminar-minha-conta".
  async function eliminarMinhaConta(evento) {
    evento.preventDefault();
    if (ocupado || aEliminarConta || !utilizador?.email) return;

    if (confirmacaoEliminacao.trim() !== "ELIMINAR") {
      setErroEliminacao("Escreve ELIMINAR para confirmar a tua decisão.");
      return;
    }
    if (!palavraPasseEliminacao) {
      setErroEliminacao("Introduz a palavra-passe da tua conta.");
      return;
    }
    if (!window.confirm(
      "Tens a certeza? A tua conta, as encomendas e as metas serão " +
      "eliminadas definitivamente. Esta ação não pode ser anulada."
    )) return;

    setAEliminarConta(true);
    setErroEliminacao("");

    try {
      // A função do Supabase DEVE confirmar novamente a palavra-passe,
      // identificar a conta autenticada e só depois eliminar essa conta.
      const { data: resposta, error } = await supabase.functions.invoke(
        "eliminar-minha-conta",
        {
          body: {
            confirmacao: "ELIMINAR",
            palavraPasse: palavraPasseEliminacao,
          },
        }
      );
      if (error || !resposta?.sucesso) {
        throw new Error("Não foi possível confirmar a identidade ou eliminar a conta.");
      }

      setPalavraPasseEliminacao("");
      setConfirmacaoEliminacao("");
      // Depois da resposta de sucesso, remove a sessão deste dispositivo.
      await supabase.auth.signOut({ scope: "local" });
      window.location.replace("/auth-test");
    } catch (falha) {
      setPalavraPasseEliminacao("");
      setErroEliminacao(
        falha.message || "Não foi possível eliminar a conta. Tenta novamente."
      );
    } finally {
      setAEliminarConta(false);
    }
  }

  // Os registos antigos mantêm-se no navegador, até autorização explícita.
  const antigas = lerEncomendas();
  const idsNaConta = new Set(encomendas.map((item) => item.id));
  const antigasPorMigrar = antigas.filter(
    (item) => encomendaValida(item) && UUID.test(item.id || "") && !idsNaConta.has(item.id)
  );

  async function migrarAntigas() {
    if (ocupado || !idConta || !antigasPorMigrar.length) return;
    const confirmar = window.confirm(
      `Encontrámos ${antigasPorMigrar.length} encomenda(s) antiga(s) neste navegador.\n\n` +
      "Confirma que são tuas e queres associá-las à conta com sessão iniciada? " +
      "Não serão removidas do navegador."
    );
    if (!confirmar) return;
    setOcupado(true);
    try {
      const linhas = antigasPorMigrar.map((item) => linhaParaGuardar(item, item.id, idConta));
      await inserirPorLotes(linhas);
      await atualizarEncomendas();
      // As metas antigas ficam intactas no navegador.
      // A meta mensal é sincronizada separadamente pelo botão "Guardar meta online".
      alert("Encomendas antigas importadas! A cópia no navegador continua intacta.");
    } catch (error) {
      alert(`Falha na migração: ${error.message}. Atualiza a página e verifica os registos antes de repetir.`);
      try { await atualizarEncomendas(); } catch { /* mantém dados anteriores */ }
    } finally { setOcupado(false); }
  }

  const valorTotal = encomendas.reduce(
    (total, item) => total + item.valor,
    0
  );

  const pontosTotal = encomendas.reduce(
    (total, item) => total + item.pontos,
    0
  );


const pontosDoMes = encomendas
  .filter((item) => item.data?.startsWith(mesAtual))
  .reduce((total, item) => total + Number(item.pontos), 0);

const metaNumerica = Math.max(1, Number(metaMensal) || 1);

const percentagem = Math.min(
  100,
  Math.round((pontosDoMes / metaNumerica) * 100)
);

const pontosEmFalta = Math.max(0, metaNumerica - pontosDoMes);


  const pendentes = encomendas.filter(
    (item) => item.estado === "Pendente"
  ).length;

  const entregues = encomendas.filter(
    (item) => item.estado === "Entregue"
  ).length;


const mesesDisponiveis = [
  ...new Set(
    encomendas
      .map((item) => item.data?.slice(0, 7))
      .filter(Boolean)
  ),
].sort().reverse();





const encomendasFiltradas = encomendas.filter((item) => {
  const correspondePesquisa = item.produto
    .toLowerCase()
    .includes(pesquisa.trim().toLowerCase());

  const correspondeEstado =
    filtroEstado === "Todos" ||
    item.estado === filtroEstado;

  const correspondeMes =
    filtroMes === "Todos" ||
    item.data?.startsWith(filtroMes);

  return (
    correspondePesquisa &&
    correspondeEstado &&
    correspondeMes
  );
});


const encomendasDoPeriodo = encomendas.filter(
  (item) =>
    filtroMes === "Todos" ||
    item.data?.startsWith(filtroMes)
);

const resumoPeriodo = encomendasDoPeriodo.reduce(
  (resumo, item) => {
    resumo.valor += Number(item.valor) || 0;
    resumo.pontos += Number(item.pontos) || 0;

    if (item.estado === "Entregue") {
      resumo.entregues++;
    } else {
      resumo.pendentes++;
    }

    return resumo;
  },
  {
    valor: 0,
    pontos: 0,
    entregues: 0,
    pendentes: 0,
  }
);

// Vendas dos últimos 6 meses com registos
const vendasPorMes = mesesDisponiveis
  .slice(0, 6)
  .reverse()
  .map((mes) => {
    const total = encomendas
      .filter((item) => item.data?.startsWith(mes))
      .reduce(
        (soma, item) => soma + (Number(item.valor) || 0),
        0
      );

    const [ano, numeroMes] = mes.split("-").map(Number);

    const nome = new Date(
      ano,
      numeroMes - 1,
      1
    ).toLocaleDateString("pt-PT", {
      month: "short",
      year: "numeric",
    });

    return { mes, nome, total };
  });

const maiorVenda = Math.max(
  1,
  ...vendasPorMes.map((item) => item.total)
);




  function limparFormulario() {
    setProduto("");
    setValor("");
    setPontos("");
    setData("");
    setIdEmEdicao(null);
  }

  function iniciarEdicao(item) {
    setIdEmEdicao(item.id);
    setProduto(item.produto);
    setValor(String(item.valor));
    setPontos(String(item.pontos));
    setData(item.data || "");

    document.getElementById("formulario-encomenda")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  async function adicionarEncomenda(evento) {
    evento.preventDefault();
    if (!idConta || ocupado) return;

    const valorNumerico = Number(valor);
    const pontosNumericos = Number(pontos);
    if (
      !produto.trim() || !data ||
      !Number.isFinite(valorNumerico) || valorNumerico <= 0 ||
      !Number.isInteger(pontosNumericos) || pontosNumericos < 0
    ) {
      alert("Preenche corretamente o produto, a data, o valor e os pontos.");
      return;
    }

    setOcupado(true);
    try {
      if (idEmEdicao !== null) {
        const { data: atualizado, error } = await supabase
          .from("encomendas")
          .update({ produto: produto.trim(), valor: valorNumerico, pontos: pontosNumericos, data })
          .eq("id", idEmEdicao)
          .eq("user_id", idConta)
          .select(COLUNAS)
          .single();
        if (error) throw error;
        if (contaAtualRef.current === idConta) {
          setEncomendas((anteriores) => anteriores.map((item) =>
            item.id === idEmEdicao ? normalizarEncomenda(atualizado) : item
          ));
        }
      } else {
        const { data: criada, error } = await supabase
          .from("encomendas")
          .insert({
            user_id: idConta,
            produto: produto.trim(),
            valor: valorNumerico,
            pontos: pontosNumericos,
            data,
            estado: "Pendente",
          })
          .select(COLUNAS)
          .single();
        if (error) throw error;
        if (contaAtualRef.current === idConta) {
          setEncomendas((anteriores) => [normalizarEncomenda(criada), ...anteriores]);
        }
      }
      if (contaAtualRef.current === idConta) limparFormulario();
    } catch (error) {
      alert(`Não foi possível guardar a encomenda: ${error.message}`);
    } finally { setOcupado(false); }
  }

  async function alterarEstado(id) {
    if (!idConta || ocupado) return;
    const item = encomendas.find((registo) => registo.id === id);
    if (!item) return;
    const novoEstado = item.estado === "Pendente" ? "Entregue" : "Pendente";
    setOcupado(true);
    try {
      const { data: atualizado, error } = await supabase
        .from("encomendas")
        .update({ estado: novoEstado })
        .eq("id", id)
        .eq("user_id", idConta)
        .select(COLUNAS)
        .single();
      if (error) throw error;
      if (contaAtualRef.current === idConta) {
        setEncomendas((anteriores) => anteriores.map((registo) =>
          registo.id === id ? normalizarEncomenda(atualizado) : registo
        ));
      }
    } catch (error) {
      alert(`Não foi possível alterar o estado: ${error.message}`);
    } finally { setOcupado(false); }
  }

  async function eliminarEncomenda(id) {
    if (!idConta || ocupado) return;
    if (!window.confirm("Eliminar esta encomenda da tua conta?")) return;
    setOcupado(true);
    try {
      const { data: apagada, error } = await supabase
        .from("encomendas")
        .delete()
        .eq("id", id)
        .eq("user_id", idConta)
        .select("id")
        .single();
      if (error || !apagada) throw error || new Error("Registo não encontrado.");
      if (contaAtualRef.current === idConta) {
        setEncomendas((anteriores) => anteriores.filter((item) => item.id !== id));
        if (idEmEdicao === id) limparFormulario();
      }
    } catch (error) {
      alert(`Não foi possível eliminar: ${error.message}`);
    } finally { setOcupado(false); }
  }

function exportarCopia() {
  if (!metaPronta) {
    alert("Aguarda que a tua meta seja carregada antes de fazeres uma cópia.");
    return;
  }
  const copia = {
    versao: 1,
    dataExportacao: new Date().toISOString(),
    encomendas: encomendas,
    metaMensal: metaMensal,
  };




  const ficheiro = new Blob(
    [JSON.stringify(copia, null, 2)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(ficheiro);

  const link = document.createElement("a");
  link.href = url;
  link.download = "copia-gestor-encomendas.json";

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

  async function importarCopia(evento) {
    const ficheiro = evento.target.files?.[0];
    evento.target.value = "";
    if (!ficheiro || ocupado || !idConta) return;
    if (ficheiro.size > 2 * 1024 * 1024) {
      alert("O ficheiro é demasiado grande.");
      return;
    }

    let copia;
    try {
      copia = JSON.parse(await ficheiro.text());
    } catch {
      alert("Não foi possível ler o ficheiro JSON.");
      return;
    }
    const dadosValidos = copia && typeof copia === "object" &&
      copia.versao === 1 && Array.isArray(copia.encomendas) &&
      copia.encomendas.every(encomendaValida) &&
      Number.isFinite(Number(copia.metaMensal)) && Number(copia.metaMensal) >= 1;
    if (!dadosValidos) {
      alert("Este ficheiro não é uma cópia válida.");
      return;
    }

    const confirmar = window.confirm(
      `Importar ${copia.encomendas.length} encomenda(s) para a tua conta?\n\n` +
      "As encomendas já existentes NÃO serão apagadas. " +
      "Voltar a importar a mesma cópia pode criar duplicados. Continuar?"
    );
    if (!confirmar) return;

    setOcupado(true);
    try {
      const linhas = copia.encomendas.map((item) =>
        linhaParaGuardar(item, crypto.randomUUID(), idConta)
      );
      await inserirPorLotes(linhas);
      await atualizarEncomendas();
      if (contaAtualRef.current === idConta) {
        // A meta da cópia é proposta para o mês atual, sem substituir
        // a meta online até a utilizadora clicar em "Guardar meta online".
        if (metaPronta) {
          setMetaPorConta((anterior) =>
            anterior.id === idConta && anterior.mes === mesAtual
              ? { ...anterior, valor: String(copia.metaMensal) }
              : anterior
          );
          setMetaAviso("Meta da cópia preenchida. Confirma-a e clica em «Guardar meta online».");
        }
        setPesquisa("");
        setFiltroEstado("Todos");
        setFiltroMes("Todos");
        limparFormulario();
      }
      alert("Cópia importada! As encomendas anteriores foram mantidas.");
    } catch (error) {
      alert(`Erro ao importar: ${error.message}. Verifica a lista antes de tentar novamente.`);
      try { await atualizarEncomendas(); } catch { /* mantém estado anterior */ }
    } finally { setOcupado(false); }
  }

  // Não mostrar encomendas de uma conta enquanto se verifica outra sessão.
  if (!sessaoVerificada) {
    return <main className="container" style={{ padding: 40 }}><p>A verificar a sessão...</p></main>;
  }

  if (!utilizador) {
    return (
      <div className="app">
        <main className="container" style={{ paddingTop: 70, textAlign: "center" }}>
          <h1>Gestor de Encomendas</h1>
          <p>Entra na tua conta para veres as tuas encomendas.</p>
          <a className="botao-principal" href="/auth-test"
            style={{ display: "inline-block", textDecoration: "none", marginTop: 20 }}>
            Entrar ou criar conta
          </a>
        </main>
      </div>
    );
  }

  if (dadosDaConta !== idConta) {
    return (
      <div className="app">
        <main className="container" style={{ paddingTop: 70, textAlign: "center" }}>
          <h1>Gestor de Encomendas</h1>
          {erroLeitura ? (
            <>
              <p>Não foi possível carregar as tuas encomendas: {erroLeitura}</p>
              <button className="botao-principal" onClick={() => setRecarregar((n) => n + 1)}>
                Tentar novamente
              </button>
            </>
          ) : <p>A carregar as tuas encomendas...</p>}
        </main>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="cabecalho">
        <div className="identidade">
          <div className="logotipo">CF</div>
          <div>
            <strong>By Christina</strong>
            <span>Gestão de encomendas</span>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <small title={utilizador.email}>{utilizador.email}</small>
          <button type="button" className="estado" onClick={terminarSessao} disabled={ocupado}>
            Terminar sessão
          </button>

          <button
            type="button"
            className="estado"
            onClick={() => {
              setMostrarEliminacao((anterior) => !anterior);
              setPalavraPasseEliminacao("");
              setConfirmacaoEliminacao("");
              setErroEliminacao("");
            }}
            disabled={ocupado || aEliminarConta}
            style={{ color: "#b42318", border: "1px solid #b42318", background: "#fff5f5" }}
          >
            Eliminar a minha conta
          </button>
        </div>
      </header>

      <main className="container">
        {mostrarEliminacao && (
          <section
            aria-labelledby="titulo-eliminar-conta"
            style={{
              marginBottom: 24,
              padding: 22,
              borderRadius: 16,
              border: "1px solid #d92d20",
              background: "#fff7f6",
              color: "#702018",
            }}
          >
            <h2 id="titulo-eliminar-conta">Eliminar a minha conta</h2>
            <p>
              Esta ação é definitiva. A tua conta, as encomendas e as metas
              guardadas online serão eliminadas. Se precisares, descarrega antes
              uma cópia de segurança dos teus dados.
            </p>
            <form onSubmit={eliminarMinhaConta}>
              <label htmlFor="confirmar-eliminacao">Escreve ELIMINAR para confirmar</label>
              <input
                id="confirmar-eliminacao"
                type="text"
                autoComplete="off"
                value={confirmacaoEliminacao}
                onChange={(e) => setConfirmacaoEliminacao(e.target.value)}
                disabled={aEliminarConta}
                required
              />
              <label htmlFor="senha-eliminacao">Confirma a tua palavra-passe</label>
              <input
                id="senha-eliminacao"
                type="password"
                autoComplete="current-password"
                value={palavraPasseEliminacao}
                onChange={(e) => setPalavraPasseEliminacao(e.target.value)}
                disabled={aEliminarConta}
                required
              />
              {erroEliminacao && (
                <p role="alert" style={{ color: "#b42318" }}>{erroEliminacao}</p>
              )}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 16 }}>
                <button
                  type="submit"
                  className="estado"
                  disabled={aEliminarConta || ocupado ||
                    confirmacaoEliminacao.trim() !== "ELIMINAR" || !palavraPasseEliminacao}
                  style={{ background: "#b42318", color: "white", border: "1px solid #b42318" }}
                >
                  {aEliminarConta ? "A eliminar..." : "Confirmar eliminação definitiva"}
                </button>
                <button
                  type="button"
                  className="estado"
                  disabled={aEliminarConta}
                  onClick={() => {
                    setMostrarEliminacao(false);
                    setPalavraPasseEliminacao("");
                    setConfirmacaoEliminacao("");
                    setErroEliminacao("");
                  }}
                >
                  Cancelar
                </button>
              </div>
            </form>
          </section>
        )}
        <section className="apresentacao">
          <span className="destaque">O meu espaço de gestão</span>
          <h1>Gestor de Encomendas</h1>
          <p>
            Organiza as tuas encomendas, acompanha os teus
            pontos e mantém tudo num só lugar.
          </p>
        </section>

        <section className="resumo">
          <article className="cartao">
            <span>Valor registado</span>
            <strong>{formatarMoeda(valorTotal)}</strong>
            <small>Total de encomendas</small>
          </article>

          <article className="cartao">
            <span>Pontos acumulados</span>
            <strong>{pontosTotal}</strong>
            <small>Pontos registados</small>
          </article>

          <article className="cartao">
            <span>Encomendas pendentes</span>
            <strong>{pendentes}</strong>
            <small>Por entregar</small>
          </article>

          <article className="cartao">
            <span>Encomendas entregues</span>
            <strong>{entregues}</strong>
            <small>Concluídas</small>
          </article>
        </section>


<section className="objetivo-mensal">
  <div className="objetivo-topo">
    <div>
      <span className="destaque">O meu objetivo</span>
      <h2>Meta de {nomeMes}</h2>
      <p>Acompanha o progresso dos teus pontos.</p>
    </div>

    <div className="campo-meta">
      <label htmlFor="meta">Meta de pontos</label>
      <input
        id="meta"
        type="number"
        min="1"
        step="1"
        value={metaMensal}
        onChange={(e) => mudarMetaMensal(e.target.value)}
        disabled={!metaPronta || metaCarregando || metaGuardando}
      />
      <button
        type="button"
        className="botao-principal"
        style={{ marginTop: 10 }}
        onClick={guardarMetaMensal}
        disabled={!metaPronta || !metaAlterada || metaGuardando || ocupado}
      >
        {metaGuardando ? "A guardar..." : "Guardar meta online"}
      </button>
      {metaCarregando && <small role="status">A carregar a meta deste mês...</small>}
      {metaAviso && <small role="status">{metaAviso}</small>}
      {metaErro && (
        <>
          <small role="alert" style={{ color: "#a32650" }}>{metaErro}</small>
          {!metaPronta && (
            <button type="button" className="estado" onClick={() => setRecarregarMetas((n) => n + 1)}>
              Tentar novamente
            </button>
          )}
        </>
      )}
    </div>
  </div>

  <div className="objetivo-numeros">
    <strong>{pontosDoMes} pontos</strong>
    <span>{percentagem}% da meta</span>
  </div>

  <div
    className="barra-progresso"
    role="progressbar"
    aria-label="Progresso da meta mensal"
    aria-valuenow={Math.min(pontosDoMes, metaNumerica)}
    aria-valuemin={0}
    aria-valuemax={metaNumerica}
  >
    <div
      className="barra-preenchida"
      style={{ width: `${percentagem}%` }}
    />
  </div>

  <p className="mensagem-meta">
    {pontosEmFalta > 0
      ? `Faltam ${pontosEmFalta} pontos para atingires a tua meta!`
      : "Parabéns! Atingiste a tua meta mensal! 🎉"}
  </p>
</section>


<section className="relatorio-mensal">
  <div className="relatorio-cabecalho">
    <span className="destaque">Análise de vendas</span>
    <h2>Resumo de encomendas</h2>
    <p>
      {filtroMes === "Todos"
        ? "Resultados de todos os períodos"
        : "Resultados do mês selecionado"}
    </p>
  </div>

  <div className="relatorio-cartoes">
    <article>
      <span>Valor registado</span>
      <strong>{formatarMoeda(resumoPeriodo.valor)}</strong>
    </article>

    <article>
      <span>Pontos acumulados</span>
      <strong>{resumoPeriodo.pontos}</strong>
    </article>

    <article>
      <span>Entregues</span>
      <strong>{resumoPeriodo.entregues}</strong>
    </article>

    <article>
      <span>Pendentes</span>
      <strong>{resumoPeriodo.pendentes}</strong>
    </article>
  </div>

  <div className="grafico-vendas">
    <h3>Evolução das vendas</h3>

    {vendasPorMes.length === 0 ? (
      <p>Ainda não existem vendas para apresentar.</p>
    ) : (
      vendasPorMes.map((item) => (
        <div className="grafico-linha" key={item.mes}>
          <span className="grafico-mes">
            {item.nome}
          </span>

          <div className="grafico-fundo">
            <div
              className="grafico-barra"
              style={{
                width: `${(item.total / maiorVenda) * 100}%`,
              }}
            />
          </div>

          <strong>{formatarMoeda(item.total)}</strong>
        </div>
      ))
    )}
  </div>
</section>


<div className="copia-seguranca">
  <div>
    <strong>Os meus dados</strong>
      <p>
        Descarrega uma cópia das encomendas desta conta.
        A importação acrescenta registos, sem apagar os existentes.
      </p>
  </div>

  <button
    type="button"
    className="botao-principal"
    onClick={exportarCopia}
    disabled={ocupado}
  >
    Descarregar cópia de segurança
  </button>


<input
  ref={ficheiroCopiaRef}
  type="file"
  accept=".json,application/json"
  onChange={importarCopia}
  disabled={ocupado}
  hidden
/>

<button
  type="button"
  className="botao-principal"
  onClick={() => ficheiroCopiaRef.current?.click()}
  disabled={ocupado}
>
  Importar cópia de segurança
</button>

</div>

{antigasPorMigrar.length > 0 && (
  <div className="copia-seguranca" style={{ marginTop: 18 }}>
    <div>
      <strong>Encomendas antigas encontradas neste navegador</strong>
      <p>
        Existem {antigasPorMigrar.length} encomenda(s) guardada(s) antes de ligares o Supabase.
        Confirma que são tuas antes de as passar para esta conta.
      </p>
    </div>
    <button type="button" className="botao-principal" onClick={migrarAntigas} disabled={ocupado}>
      Passar encomendas antigas para a minha conta
    </button>
  </div>
)}

        <div className="area-trabalho">
          <section className="painel" id="formulario-encomenda">
            <h2>{idEmEdicao !== null ? "Editar encomenda" : "Nova encomenda"}</h2>
            <p>
              {idEmEdicao !== null
                ? "Altera os campos e guarda as alterações."
                : "Adiciona os dados de uma encomenda."}
            </p>

            <form onSubmit={adicionarEncomenda}>

            
<label htmlFor="data">Data da encomenda</label>
<input
  id="data"
  type="date"
  lang="pt-PT"
  value={data}
  onChange={(e) => setData(e.target.value)}
  required
/>



              <label htmlFor="produto">Produto</label>
              <input
                id="produto"
                type="text"
                placeholder="Ex.: Perfume"
                value={produto}
                onChange={(e) => setProduto(e.target.value)}
                required
              />

              <label htmlFor="valor">Valor (€)</label>
              <input
                id="valor"
                type="number"
                min="0.01"
                step="0.01"
                placeholder="Ex.: 35"
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                required
              />

              <label htmlFor="pontos">Pontos</label>
              <input
                id="pontos"
                type="number"
                min="0"
                step="1"
                placeholder="Ex.: 25"
                value={pontos}
                onChange={(e) => setPontos(e.target.value)}
                required
              />

              <button type="submit" className="botao-principal" disabled={ocupado}>
                {idEmEdicao !== null
                  ? "Guardar alterações"
                  : "+ Adicionar encomenda"}
              </button>

              {idEmEdicao !== null && (
                <button
                  type="button"
                  className="botao-principal"
                  style={{ background: "#f0e2f8", color: "#73469b" }}
                  onClick={limparFormulario}
                  disabled={ocupado}
                >
                  Cancelar edição
                </button>
              )}
            </form>
          </section>

          <section className="painel">
            <h2>As minhas encomendas</h2>
            <p>Acompanha os teus registos.</p>


<div className="filtro-encomendas">
  <label htmlFor="filtroEstado">Filtrar por estado</label>
  <select
    id="filtroEstado"
    value={filtroEstado}
    onChange={(e) => setFiltroEstado(e.target.value)}
  >
    <option value="Todos">Todas as encomendas</option>
    <option value="Pendente">Pendentes</option>
    <option value="Entregue">Entregues</option>
  </select>
</div>


<div className="filtro-encomendas">
  <label htmlFor="filtroMes">Filtrar por mês</label>

  <select
    id="filtroMes"
    value={filtroMes}
    onChange={(e) => setFiltroMes(e.target.value)}
  >
    <option value="Todos">Todos os meses</option>

    {mesesDisponiveis.map((mes) => {
      const [ano, numeroMes] = mes.split("-").map(Number);

      const nome = new Date(
        ano,
        numeroMes - 1,
        1
      ).toLocaleDateString("pt-PT", {
        month: "long",
        year: "numeric",
      });

      return (
        <option key={mes} value={mes}>
          {nome}
        </option>
      );
    })}
  </select>
</div>




<input
  type="search"
  className="pesquisa-encomendas"
  placeholder="Pesquisar produto..."
  aria-label="Pesquisar encomendas"
  value={pesquisa}
  onChange={(e) => setPesquisa(e.target.value)}
/>

{encomendas.length > 0 &&
  encomendasFiltradas.length === 0 && (
    <p>Nenhuma encomenda encontrada.</p>
  )}


            {encomendas.length === 0 ? (
              <div className="vazio">
                <div className="vazio-icone">✦</div>
                <strong>Ainda não há encomendas</strong>
                <span>
                  Adiciona a primeira para começares.
                </span>
              </div>
            ) : (
              <div className="lista-encomendas">
                {encomendasFiltradas.map((item) => (
                  <article className="encomenda" key={item.id}>
                    <div className="encomenda-info">
                      <h3>{item.produto}</h3>
                      <span>
                        {formatarMoeda(item.valor)}
                        {" · "}
                        
                    {item.pontos} pontos
                    {" · "}
                    {item.data
                    ? item.data.split("-").reverse().join("/")
                    : "Sem data"}

                      </span>
                    </div>

                    <div className="acoes">
                      <button
                        type="button"
                        className="estado"
                        style={{ background: "#eee2f7", color: "#73469b" }}
                        onClick={() => iniciarEdicao(item)}
                        disabled={ocupado}
                        aria-label={`Editar ${item.produto}`}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className={
                          item.estado === "Entregue"
                            ? "estado entregue"
                            : "estado pendente"
                        }
                        onClick={() => alterarEstado(item.id)}
                        disabled={ocupado}
                      >
                        {item.estado}
                      </button>

                      <button
                        type="button"
                        className="eliminar"
                        onClick={() => eliminarEncomenda(item.id)}
                        disabled={ocupado}
                        aria-label={`Eliminar ${item.produto}`}
                      >
                        ×
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      
<footer className="rodape">
  Desenvolvido por Christina Fernandes

  <span>
    As encomendas e as metas mensais guardadas ficam na tua conta Supabase.
  </span>

  <div
    style={{
      display: "flex",
      justifyContent: "center",
      flexWrap: "wrap",
      gap: "18px",
      marginTop: "12px",
    }}
  >
    <a href="/privacidade.html">
      Política de Privacidade
    </a>

    <a href="/eliminar-conta.html">
      Eliminação de conta e dados
    </a>
  </div>
</footer>

    </div>
  );
}

export default App;
