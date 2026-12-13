import { useState, useEffect, useRef } from "react";
import "./App.css";

const CHAVE = "gestor-encomendas-v1";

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
  const [encomendas, setEncomendas] = useState(lerEncomendas);
  const [produto, setProduto] = useState("");
  const [pesquisa, setPesquisa] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("Todos");
  const ficheiroCopiaRef = useRef(null);

const [filtroMes, setFiltroMes] = useState("Todos");

  const [valor, setValor] = useState("");
  const [pontos, setPontos] = useState("");

const [metaMensal, setMetaMensal] = useState(
  () => localStorage.getItem("meta-mensal-v1") ?? "300"
);

  const [data, setData] = useState("");
  const [idEmEdicao, setIdEmEdicao] = useState(null);

  useEffect(() => {
    localStorage.setItem(CHAVE, JSON.stringify(encomendas));
  }, [encomendas]);


useEffect(() => {
  localStorage.setItem("meta-mensal-v1", metaMensal);
}, [metaMensal]);


  const valorTotal = encomendas.reduce(
    (total, item) => total + item.valor,
    0
  );

  const pontosTotal = encomendas.reduce(
    (total, item) => total + item.pontos,
    0
  );


const hoje = new Date();

const mesAtual = `${hoje.getFullYear()}-${String(
  hoje.getMonth() + 1
).padStart(2, "0")}`;

const nomeMes = hoje.toLocaleDateString("pt-PT", {
  month: "long",
  year: "numeric",
});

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

  function adicionarEncomenda(evento) {
    evento.preventDefault();

    const valorNumerico = Number(valor);
    const pontosNumericos = Number(pontos);

    if (
      !produto.trim() ||
      !data ||
      !Number.isFinite(valorNumerico) ||
      valorNumerico <= 0 ||
      !Number.isInteger(pontosNumericos) ||
      pontosNumericos < 0
    ) {
      alert("Preenche corretamente o produto, a data, o valor e os pontos.");
      return;
    }

    if (idEmEdicao !== null) {
      // Atualiza a encomenda sem alterar o seu ID nem o estado.
      setEncomendas((anteriores) =>
        anteriores.map((item) =>
          item.id === idEmEdicao
            ? {
                ...item,
                produto: produto.trim(),
                valor: valorNumerico,
                pontos: pontosNumericos,
                data,
              }
            : item
        )
      );
    } else {
      const novaEncomenda = {
        id: crypto.randomUUID(),
        produto: produto.trim(),
        valor: valorNumerico,
        pontos: pontosNumericos,
        data,
        estado: "Pendente",
      };

      setEncomendas((anteriores) => [novaEncomenda, ...anteriores]);
    }

    limparFormulario();
  }

  function alterarEstado(id) {
    setEncomendas((anteriores) =>
      anteriores.map((item) =>
        item.id === id
          ? {
              ...item,
              estado:
                item.estado === "Pendente"
                  ? "Entregue"
                  : "Pendente",
            }
          : item
      )
    );
  }

  function eliminarEncomenda(id) {
    if (!window.confirm("Eliminar esta encomenda?")) return;

    setEncomendas((anteriores) =>
      anteriores.filter((item) => item.id !== id)
    );

    if (idEmEdicao === id) limparFormulario();
  }


function exportarCopia() {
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
  
    if (!ficheiro) return;
  
    if (ficheiro.size > 2 * 1024 * 1024) {
      alert("O ficheiro é demasiado grande.");
      return;
    }
  
    try {
      const conteudo = await ficheiro.text();
      const copia = JSON.parse(conteudo);
  
      const encomendasValidas =
        copia !== null &&
        typeof copia === "object" &&
        copia.versao === 1 &&
        Array.isArray(copia.encomendas) &&
        copia.encomendas.every((item) =>
          item !== null &&
          typeof item === "object" &&
          typeof item.id === "string" &&
          typeof item.produto === "string" &&
          item.produto.trim().length > 0 &&
          Number.isFinite(item.valor) &&
          item.valor >= 0 &&
          Number.isFinite(item.pontos) &&
          item.pontos >= 0 &&
          ["Pendente", "Entregue"].includes(item.estado) &&
          (
            !item.data ||
            (
              typeof item.data === "string" &&
              /^\d{4}-\d{2}-\d{2}$/.test(item.data)
            )
          )
        );
  
      const metaValida =
        copia !== null &&
        Number.isFinite(Number(copia.metaMensal)) &&
        Number(copia.metaMensal) >= 1;
  
      if (!encomendasValidas || !metaValida) {
        alert("Este ficheiro não é uma cópia válida.");
        return;
      }
  
      const confirmar = window.confirm(
        "Atenção! Restaurar esta cópia vai substituir " +
        "as encomendas atuais. Queres continuar?"
      );
  
      if (!confirmar) return;
  
      setEncomendas(copia.encomendas);
      setMetaMensal(String(copia.metaMensal));
  
      setPesquisa("");
      setFiltroEstado("Todos");
      setFiltroMes("Todos");
      limparFormulario();
  
      alert("Cópia de segurança restaurada com sucesso!");
    } catch {
      alert("Não foi possível ler o ficheiro JSON.");
    }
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

        <span className="versao">Versão 1.0</span>
      </header>

      <main className="container">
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
        onChange={(e) => setMetaMensal(e.target.value)}
      />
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
      Guarda uma cópia das tuas encomendas
      para não perderes os registos.
    </p>
  </div>

  <button
    type="button"
    className="botao-principal"
    onClick={exportarCopia}
  >
    Descarregar cópia de segurança
  </button>


<input
  ref={ficheiroCopiaRef}
  type="file"
  accept=".json,application/json"
  onChange={importarCopia}
  hidden
/>

<button
  type="button"
  className="botao-principal"
  onClick={() => ficheiroCopiaRef.current?.click()}
>
  Restaurar cópia de segurança
</button>

</div>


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

              <button type="submit" className="botao-principal">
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
                      >
                        {item.estado}
                      </button>

                      <button
                        type="button"
                        className="eliminar"
                        onClick={() => eliminarEncomenda(item.id)}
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
          Os dados são guardados apenas neste navegador.
        </span>
      </footer>
    </div>
  );
}

export default App;
