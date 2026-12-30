// ==========================================
// 1. CONFIGURACAO SUPABASE (LUCCAS PIZZAS)
// ==========================================
const SUPABASE_URL = 'https://ofxbuxjljweectdmvznk.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9meGJ1eGpsandlZWN0ZG12em5rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5Njk2NTYsImV4cCI6MjExMjU0NTY1Nn0.bXCw_jZ7l9DpPESvEXANQu-fmPSy_I-7WukyRQAw6qI';

const LIMITE_TOP_POSICOES = 30;
const STORAGE_BT_KEY = 'luccas_pizzas_bt_sessao_v1';
const STORAGE_BORDAS_KEY = 'luccas_pizzas_bordas_v1';

const BORDAS_PADRAO = [
    { id: 1, nome: 'Catupiry', preco_g: 6, preco_m: 4, disponivel: true },
    { id: 2, nome: 'Cheddar', preco_g: 6, preco_m: 4, disponivel: true },
    { id: 3, nome: 'Chocolate', preco_g: 8, preco_m: 4, disponivel: true },
    { id: 4, nome: 'Goiabada', preco_g: 8, preco_m: 4, disponivel: true }
];

function criarClienteSupabase() {
    const sdk = window.supabase;
    if (!sdk || typeof sdk.createClient !== 'function') {
        console.error('SDK do Supabase nao carregado. Verifique a tag script antes do app.js.');
        return null;
    }
    const url = String(SUPABASE_URL || '').trim();
    const key = String(SUPABASE_KEY || '').trim();
    if (!url || !key) {
        console.error('SUPABASE_URL ou SUPABASE_KEY vazia.');
        return null;
    }
    return sdk.createClient(url, key);
}

const supabaseClient = criarClienteSupabase();

let todosProdutos = [];
let todasBordas = [...BORDAS_PADRAO];
let todasComandas = [];
let categoriaAtual = 'PIZZAS SALGADAS';
let carrinho = [];
let modalidadePedido = 'Retirada';
let produtoSelecionadoModal = null;
let modoModalAtual = 'UNICO';
let tamanhoSelecionadoModal = 'G';
let bordaSelecionadaModal = '';

const impressorasBT = {
    1: { device: null, characteristic: null, nome: 'RP80-PLUS' },
    2: { device: null, characteristic: null, nome: 'RP80-PLUS #2' }
};

// ==========================================
// 2. INICIALIZACAO AUTOMATICA
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
    atualizarBotaoBluetoothUI(1, false);
    atualizarBotaoBluetoothUI(2, false);
    await tentarReconectarBluetoothEmSegundoPlano();

    await Promise.all([carregarProdutos(), carregarBordas()]);

    if (document.getElementById('grid-produtos')) {
        configurarAbas();
        alterarModalidade('Retirada');
        renderizarCatalogo();
        renderizarCarrinho();
    }

    if (document.getElementById('form-produto')) {
        configurarFormularioAdmin();
        configurarFormularioBordasAdmin();
        renderizarTop30Admin();
        renderizarListaAdmin();
        renderizarListaBordasAdmin();
        await carregarComandasAdmin();
    }
});

// ==========================================
// 3. DADOS, ORDENACAO (1o-30o), BORDAS E CALCULOS
// ==========================================
function obterOrdemProduto(prod) {
    const val = Number(prod && prod.ordem);
    if (Number.isFinite(val) && val >= 1 && val <= LIMITE_TOP_POSICOES) return val;
    if (Number.isFinite(val) && val > LIMITE_TOP_POSICOES && val < 999) return val;
    return 999;
}

function ordenarProdutosParaGrade(lista) {
    return [...lista].sort((a, b) => {
        const ordemA = obterOrdemProduto(a);
        const ordemB = obterOrdemProduto(b);
        if (ordemA !== ordemB) return ordemA - ordemB;
        return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
    });
}

async function carregarProdutos() {
    if (!supabaseClient) {
        todosProdutos = [];
        return;
    }

    const { data, error } = await supabaseClient
        .from('produtos')
        .select('*');

    if (error) {
        console.error('Erro ao carregar produtos:', error);
        todosProdutos = [];
        return;
    }

    todosProdutos = ordenarProdutosParaGrade(data || []);
}

async function carregarBordas() {
    if (supabaseClient) {
        const { data, error } = await supabaseClient
            .from('bordas')
            .select('*')
            .order('id', { ascending: true });

        if (!error && Array.isArray(data) && data.length) {
            todasBordas = data;
            try { localStorage.setItem(STORAGE_BORDAS_KEY, JSON.stringify(todasBordas)); } catch (_) {}
            return;
        }
    }

    try {
        const salvo = JSON.parse(localStorage.getItem(STORAGE_BORDAS_KEY) || 'null');
        if (Array.isArray(salvo) && salvo.length) {
            todasBordas = salvo;
            return;
        }
    } catch (_) {}

    todasBordas = [...BORDAS_PADRAO];
}

function ehPizzaDoce(categoria) {
    return normalizarTexto(categoria).includes('DOCE');
}

function ehPizzaSalgada(categoria) {
    return normalizarTexto(categoria).includes('SALGADA');
}

function ehPizza(categoria) {
    return ehPizzaDoce(categoria) || ehPizzaSalgada(categoria);
}

function ehCategoriaSemTamanho(categoria) {
    const c = normalizarTexto(categoria);
    return c.includes('BEBIDA') || c.includes('YAKISOBA');
}

// Todas as bordas ativas aparecem em todas as pizzas (doces e salgadas)
function obterOpcoesBordasPorCategoria(categoria) {
    if (!ehPizza(categoria)) return [];
    return todasBordas
        .filter((b) => b && b.disponivel !== false && String(b.nome || '').trim())
        .map((b) => String(b.nome).trim());
}

function obterPrecoBorda(categoria, bordaNome, tamanho = 'G') {
    if (!bordaNome || !ehPizza(categoria)) return 0;
    const tam = tamanho === 'M' ? 'M' : 'G';
    const bordaObj = todasBordas.find(
        (b) => normalizarTexto(b.nome) === normalizarTexto(bordaNome)
    );
    if (!bordaObj) return 0;
    const val = tam === 'G' ? Number(bordaObj.preco_g || 0) : Number(bordaObj.preco_m || 0);
    return Number.isFinite(val) && val > 0 ? Number(val.toFixed(2)) : 0;
}

function obterPrecoPorTamanho(prod, tamanho = 'G') {
    const m = Number(prod.preco_m || 0);
    const g = Number(prod.preco_g || 0);
    const base = Number(prod.preco || 0);

    if (ehCategoriaSemTamanho(prod.categoria)) {
        return base || g || m || 0;
    }

    if (tamanho === 'G' && g > 0) return g;
    if (tamanho === 'M' && m > 0) return m;
    if (g > 0) return g;
    if (m > 0) return m;
    return base;
}

// 2 sabores saem sempre pelo valor inteiro da metade mais cara
function calcularPrecoDoisSabores(saboresSelecionados, tamanho = 'G') {
    if (!saboresSelecionados || saboresSelecionados.length === 0) return 0;

    const maiorValor = saboresSelecionados.reduce((maior, sabor) => {
        const valorSabor = obterPrecoPorTamanho(sabor, tamanho);
        return valorSabor > maior ? valorSabor : maior;
    }, 0);

    return Number(maiorValor.toFixed(2));
}

function formatarMoeda(valor) {
    return Number(valor || 0).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL'
    });
}

function normalizarTexto(txt) {
    return String(txt || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toUpperCase();
}

function categoriaCombate(catProduto, catAba) {
    const p = normalizarTexto(catProduto);
    const a = normalizarTexto(catAba);

    if (!a || a === 'TODOS' || a === 'TODAS') return true;
    if (p === a) return true;
    if (a.includes('DOCE') && p.includes('DOCE')) return true;
    if (a.includes('SALGADA') && p.includes('SALGADA')) return true;
    if (a.includes('YAKISOBA') && p.includes('YAKISOBA')) return true;
    if (a.includes('BEBIDA') && p.includes('BEBIDA')) return true;

    return p.includes(a) || a.includes(p);
}

function obterChaveDiaLocal(isoOrDate) {
    const d = isoOrDate ? new Date(isoOrDate) : new Date();
    if (Number.isNaN(d.getTime())) return '';
    const ano = d.getFullYear();
    const mes = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
}

function obterChaveMesLocal(isoOrDate) {
    const chaveDia = obterChaveDiaLocal(isoOrDate);
    return chaveDia ? chaveDia.slice(0, 7) : '';
}

function formatarDataHoraBR(isoOrDate) {
    const d = isoOrDate ? new Date(isoOrDate) : new Date();
    if (Number.isNaN(d.getTime())) return '-';
    return d.toLocaleString('pt-BR');
}

function formatarDiaBR(chaveDia) {
    if (!chaveDia) return '-';
    const partes = chaveDia.split('-');
    if (partes.length !== 3) return chaveDia;
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function rolarParaComanda() {
    const seletores = [
        '#area-comanda',
        '#comanda',
        '#resumo-comanda',
        '.area-comanda',
        '.comanda-lateral',
        '#itens-carrinho'
    ];

    let alvo = null;
    for (const sel of seletores) {
        const el = document.querySelector(sel);
        if (el) {
            alvo = el;
            break;
        }
    }

    setTimeout(() => {
        if (alvo && typeof alvo.scrollIntoView === 'function') {
            alvo.scrollIntoView({ behavior: 'smooth', block: 'end' });
        } else {
            window.scrollTo({
                top: document.documentElement.scrollHeight,
                behavior: 'smooth'
            });
        }
    }, 120);
}

// ==========================================
// 4. VITRINE / CATALOGO (INDEX.HTML)
// ==========================================
function configurarAbas() {
    const botoesAbas = document.querySelectorAll('.aba-categoria');
    if (!botoesAbas.length) return;

    botoesAbas.forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            botoesAbas.forEach((b) => b.classList.remove('ativa'));
            btn.classList.add('ativa');

            categoriaAtual = btn.dataset.categoria || btn.textContent.trim();
            renderizarCatalogo();
        });
    });
}

function renderizarCatalogo() {
    const grid = document.getElementById('grid-produtos');
    if (!grid) return;

    const filtrados = ordenarProdutosParaGrade(
        todosProdutos.filter((p) => {
            const disponivel = p.disponivel !== false;
            return disponivel && categoriaCombate(p.categoria, categoriaAtual);
        })
    );

    if (!filtrados.length) {
        grid.innerHTML = `<p class="vazio-aviso">Nenhum produto cadastrado em "${categoriaAtual}".</p>`;
        return;
    }

    grid.innerHTML = filtrados
        .map((prod) => {
            const precoM = Number(prod.preco_m || 0);
            const precoG = Number(prod.preco_g || 0);
            const precoUnico = Number(prod.preco || 0);
            const semTamanho = ehCategoriaSemTamanho(prod.categoria);

            let precoTexto = formatarMoeda(precoUnico || precoG || precoM);
            if (!semTamanho) {
                if (precoG > 0 && precoM > 0) {
                    precoTexto = `G: ${formatarMoeda(precoG)} | M: ${formatarMoeda(precoM)}`;
                } else if (precoG > 0) {
                    precoTexto = `G: ${formatarMoeda(precoG)}`;
                } else if (precoM > 0) {
                    precoTexto = `M: ${formatarMoeda(precoM)}`;
                }
            }

            const fotoHtml = prod.imagem_url
                ? `<img src="${prod.imagem_url}" alt="${prod.nome}" class="produto-img" loading="lazy">`
                : `<div class="produto-img sem-foto">Sem foto</div>`;

            const temTamanhoG = !semTamanho && precoG > 0;
            const botaoDoisSaboresHtml = temTamanhoG
                ? `<button type="button" class="btn-dois-sabores" onclick="abrirModalDoisSabores(${prod.id})">2 SABORES</button>`
                : '';

            return `
                <div class="card-produto">
                    ${fotoHtml}
                    <div class="card-corpo">
                        <h3>${prod.nome}</h3>
                        <p class="descricao">${prod.descricao || ''}</p>
                        <div class="card-rodape">
                            <span class="preco">${precoTexto}</span>
                            <div class="acoes-card-botoes">
                                <button type="button" class="btn-escolher" onclick="abrirModalEscolhaSimples(${prod.id})">
                                    ESCOLHER
                                </button>
                                ${botaoDoisSaboresHtml}
                            </div>
                        </div>
                    </div>
                </div>
            `;
        })
        .join('');
}

// ==========================================
// 5. MODAIS: ESCOLHER E 2 SABORES
// ==========================================
function definirTamanhoPadrao(prod) {
    if (ehCategoriaSemTamanho(prod.categoria)) return '';
    if (Number(prod.preco_g || 0) > 0) return 'G';
    if (Number(prod.preco_m || 0) > 0) return 'M';
    return 'G';
}

function obterCategoriaAtivaParaBordas(saboresEscolhidos = []) {
    if (modoModalAtual === 'DOIS_SABORES' && saboresEscolhidos.length) {
        return 'PIZZAS SALGADAS';
    }
    return (produtoSelecionadoModal && produtoSelecionadoModal.categoria) || '';
}

function renderizarSeletorBordas(categoriaRef) {
    const bloco = document.getElementById('bloco-bordas');
    const lista = document.getElementById('lista-bordas');
    if (!bloco || !lista) return;

    const opcoes = obterOpcoesBordasPorCategoria(categoriaRef);
    if (!opcoes.length) {
        bordaSelecionadaModal = '';
        bloco.style.display = 'none';
        lista.innerHTML = '';
        return;
    }

    if (bordaSelecionadaModal && !opcoes.some((o) => normalizarTexto(o) === normalizarTexto(bordaSelecionadaModal))) {
        bordaSelecionadaModal = '';
    }

    bloco.style.display = 'block';
    const tam = tamanhoSelecionadoModal === 'M' ? 'M' : 'G';

    const montarBotaoBorda = (nomeBorda) => {
        const precoBorda = obterPrecoBorda(categoriaRef, nomeBorda, tam);
        const nomeEscapado = String(nomeBorda).replace(/'/g, "\\'");
        const ativo = normalizarTexto(bordaSelecionadaModal) === normalizarTexto(nomeBorda) ? 'ativo' : '';
        return `
            <button
                type="button"
                class="btn-borda ${ativo}"
                onclick="selecionarBordaModal('${nomeEscapado}')"
            >
                ${nomeBorda} (${tam}) - ${formatarMoeda(precoBorda)}
            </button>
        `;
    };

    const esquerdaPrioridade = ['CHEDDAR', 'CATUPIRY'];
    const direitaPrioridade = ['CHOCOLATE', 'GOIABADA'];

    const esquerda = [];
    const direita = [];
    const extras = [];

    opcoes.forEach((nome) => {
        const n = normalizarTexto(nome);
        if (esquerdaPrioridade.includes(n)) {
            esquerda.push(nome);
        } else if (direitaPrioridade.includes(n)) {
            direita.push(nome);
        } else {
            extras.push(nome);
        }
    });

    esquerda.sort((a, b) => esquerdaPrioridade.indexOf(normalizarTexto(a)) - esquerdaPrioridade.indexOf(normalizarTexto(b)));
    direita.sort((a, b) => direitaPrioridade.indexOf(normalizarTexto(a)) - direitaPrioridade.indexOf(normalizarTexto(b)));

    extras.forEach((nome, idx) => {
        if (idx % 2 === 0) esquerda.push(nome);
        else direita.push(nome);
    });

    const botaoSemBorda = `
        <button
            type="button"
            class="btn-borda ${bordaSelecionadaModal === '' ? 'ativo' : ''}"
            style="grid-column: 1 / -1; width: 100%;"
            onclick="selecionarBordaModal('')"
        >
            Sem borda (R$ 0,00)
        </button>
    `;

    lista.style.display = 'grid';
    lista.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';
    lista.style.gap = '8px';

    lista.innerHTML = `
        ${botaoSemBorda}
        <div class="bordas-col-esquerda" style="display: flex; flex-direction: column; gap: 8px;">
            ${esquerda.map(montarBotaoBorda).join('')}
        </div>
        <div class="bordas-col-direita" style="display: flex; flex-direction: column; gap: 8px;">
            ${direita.map(montarBotaoBorda).join('')}
        </div>
    `;
}

function renderizarSeletorTamanhos(prod) {
    const containerTam = document.getElementById('modal-tamanhos');
    if (!containerTam) return;

    const semTamanho = ehCategoriaSemTamanho(prod.categoria);
    const precoM = Number(prod.preco_m || 0);
    const precoG = Number(prod.preco_g || 0);
    const precoBase = Number(prod.preco || 0);

    if (semTamanho) {
        tamanhoSelecionadoModal = '';
        const valorItem = precoBase || precoG || precoM || 0;
        containerTam.innerHTML = `<button type="button" class="btn-tamanho ativo">Valor - ${formatarMoeda(valorItem)}</button>`;
        return;
    }

    if (modoModalAtual === 'DOIS_SABORES') {
        tamanhoSelecionadoModal = 'G';
        const saboresEscolhidos = obterSaboresSelecionadosModal();
        const listaFinal = saboresEscolhidos.length ? saboresEscolhidos : [prod];
        const valorMaiorG = calcularPrecoDoisSabores(listaFinal, 'G');
        containerTam.innerHTML = `
            <button type="button" class="btn-tamanho ativo" onclick="selecionarTamanhoModal('G')">
                Tamanho G (maior sabor): ${formatarMoeda(valorMaiorG)}
            </button>
        `;
        return;
    }

    const opcoes = [];
    if (precoG > 0) opcoes.push({ tam: 'G', rotulo: `Tamanho G - ${formatarMoeda(precoG)}` });
    if (precoM > 0) opcoes.push({ tam: 'M', rotulo: `Tamanho M - ${formatarMoeda(precoM)}` });
    if (!opcoes.length) opcoes.push({ tam: 'G', rotulo: `Padrao - ${formatarMoeda(precoBase)}` });

    containerTam.innerHTML = opcoes
        .map((op) => `
            <button
                type="button"
                class="btn-tamanho ${tamanhoSelecionadoModal === op.tam ? 'ativo' : ''}"
                onclick="selecionarTamanhoModal('${op.tam}')"
            >
                ${op.rotulo}
            </button>
        `)
        .join('');
}

window.abrirModalEscolhaSimples = function (produtoId) {
    const prod = todosProdutos.find((p) => Number(p.id) === Number(produtoId));
    if (!prod) return;

    produtoSelecionadoModal = prod;
    modoModalAtual = 'UNICO';
    tamanhoSelecionadoModal = definirTamanhoPadrao(prod);
    bordaSelecionadaModal = '';

    const modal = document.getElementById('modal-produto');
    const titulo = document.getElementById('modal-titulo');
    const desc = document.getElementById('modal-descricao');
    const blocoSabores = document.getElementById('bloco-sabores');

    if (titulo) {
        titulo.textContent = ehCategoriaSemTamanho(prod.categoria)
            ? `${prod.nome} - Selecionar`
            : `${prod.nome} - Tamanho e Valor`;
    }
    if (desc) {
        desc.textContent = prod.descricao || (
            ehCategoriaSemTamanho(prod.categoria)
                ? 'Confirme para adicionar a comanda.'
                : 'Escolha o tamanho e, se quiser, a borda recheada.'
        );
    }
    if (blocoSabores) blocoSabores.style.display = 'none';

    renderizarSeletorTamanhos(prod);
    renderizarSeletorBordas(prod.categoria);
    atualizarResumoModal();

    if (modal) {
        modal.classList.add('ativo');
        modal.style.display = 'flex';
    }
};

window.abrirModalDoisSabores = function (produtoId) {
    const prod = todosProdutos.find((p) => Number(p.id) === Number(produtoId));
    if (!prod) return;

    if (ehCategoriaSemTamanho(prod.categoria) || Number(prod.preco_g || 0) <= 0) {
        return alert('A opcao de 2 sabores esta disponivel apenas para pizzas no tamanho G.');
    }

    produtoSelecionadoModal = prod;
    modoModalAtual = 'DOIS_SABORES';
    tamanhoSelecionadoModal = 'G';
    bordaSelecionadaModal = '';

    const modal = document.getElementById('modal-produto');
    const titulo = document.getElementById('modal-titulo');
    const desc = document.getElementById('modal-descricao');
    const blocoSabores = document.getElementById('bloco-sabores');
    const instrucao = document.getElementById('instrucao-sabores');
    const listaSabores = document.getElementById('lista-sabores');

    if (titulo) titulo.textContent = `2 Sabores (Tamanho G) - A partir de ${prod.nome}`;
    if (desc) desc.textContent = 'Disponivel apenas no tamanho G. Valor pelo sabor mais caro.';
    if (blocoSabores) blocoSabores.style.display = 'block';
    if (instrucao) instrucao.textContent = 'Marque ate 2 sabores (vale o valor da metade mais cara):';

    if (listaSabores) {
        const opcoesPizzas = ordenarProdutosParaGrade(
            todosProdutos.filter((p) => p.disponivel !== false && ehPizza(p.categoria) && Number(p.preco_g || 0) > 0)
        );

        listaSabores.innerHTML = opcoesPizzas
            .map((item) => {
                const checked = Number(item.id) === Number(prod.id) ? 'checked' : '';
                const valorGItem = formatarMoeda(Number(item.preco_g || 0));
                const tipoTag = ehPizzaDoce(item.categoria) ? 'Doce' : 'Salgada';
                return `
                    <label class="sabor-item">
                        <input
                            type="checkbox"
                            class="check-sabor"
                            value="${item.id}"
                            ${checked}
                            onchange="validarLimiteDoisSabores(); renderizarSeletorTamanhos(produtoSelecionadoModal); atualizarResumoModal()"
                        >
                        <span>${item.nome} [${tipoTag}] (G: ${valorGItem})</span>
                    </label>
                `;
            })
            .join('');
    }

    renderizarSeletorTamanhos(prod);
    renderizarSeletorBordas(prod.categoria);
    atualizarResumoModal();

    if (modal) {
        modal.classList.add('ativo');
        modal.style.display = 'flex';
    }
};

window.fecharModalProduto = function () {
    const modal = document.getElementById('modal-produto');
    if (!modal) return;
    modal.classList.remove('ativo');
    modal.style.display = 'none';
    produtoSelecionadoModal = null;
    bordaSelecionadaModal = '';
};

window.selecionarTamanhoModal = function (tam) {
    if (produtoSelecionadoModal && ehCategoriaSemTamanho(produtoSelecionadoModal.categoria)) {
        tamanhoSelecionadoModal = '';
    } else {
        tamanhoSelecionadoModal = modoModalAtual === 'DOIS_SABORES' ? 'G' : tam;
    }
    if (produtoSelecionadoModal) {
        renderizarSeletorTamanhos(produtoSelecionadoModal);
        renderizarSeletorBordas(obterCategoriaAtivaParaBordas(obterSaboresSelecionadosModal()));
    }
    atualizarResumoModal();
};

window.selecionarBordaModal = function (nomeBorda) {
    bordaSelecionadaModal = nomeBorda || '';
    if (produtoSelecionadoModal) {
        renderizarSeletorBordas(obterCategoriaAtivaParaBordas(obterSaboresSelecionadosModal()));
    }
    atualizarResumoModal();
};

function obterSaboresSelecionadosModal() {
    const checks = Array.from(document.querySelectorAll('.check-sabor:checked'));
    return checks
        .map((c) => todosProdutos.find((p) => Number(p.id) === Number(c.value)))
        .filter(Boolean);
}

window.validarLimiteDoisSabores = function () {
    const checks = Array.from(document.querySelectorAll('.check-sabor:checked'));
    if (checks.length > 2) {
        checks[checks.length - 1].checked = false;
        alert('Voce pode selecionar no maximo 2 sabores.');
    }
};

window.atualizarResumoModal = function () {
    if (!produtoSelecionadoModal) return;
    const elTotal = document.getElementById('modal-preco-total');
    if (!elTotal) return;

    if (modoModalAtual === 'UNICO') {
        const precoBase = obterPrecoPorTamanho(produtoSelecionadoModal, tamanhoSelecionadoModal);
        const precoBorda = obterPrecoBorda(produtoSelecionadoModal.categoria, bordaSelecionadaModal, tamanhoSelecionadoModal);
        elTotal.textContent = formatarMoeda(Number((precoBase + precoBorda).toFixed(2)));
        return;
    }

    const saboresEscolhidos = obterSaboresSelecionadosModal();
    const listaFinal = saboresEscolhidos.length ? saboresEscolhidos : [produtoSelecionadoModal];
    const catBordas = obterCategoriaAtivaParaBordas(listaFinal);
    renderizarSeletorBordas(catBordas);

    const totalBase = calcularPrecoDoisSabores(listaFinal, 'G');
    const precoBorda = obterPrecoBorda(catBordas, bordaSelecionadaModal, 'G');
    elTotal.textContent = formatarMoeda(Number((totalBase + precoBorda).toFixed(2)));
};

window.confirmarModalProduto = function () {
    if (!produtoSelecionadoModal) return;

    const semTamanho = ehCategoriaSemTamanho(produtoSelecionadoModal.categoria);

    if (modoModalAtual === 'UNICO') {
        const precoBase = obterPrecoPorTamanho(produtoSelecionadoModal, tamanhoSelecionadoModal);
        const precoBorda = obterPrecoBorda(produtoSelecionadoModal.categoria, bordaSelecionadaModal, tamanhoSelecionadoModal);
        const precoUnitario = Number((precoBase + precoBorda).toFixed(2));
        const tamSalvo = semTamanho ? null : (tamanhoSelecionadoModal || 'G');
        const sufixoBorda = bordaSelecionadaModal ? ` + Borda ${bordaSelecionadaModal}` : '';

        adicionarItemNaComanda({
            tipo_item: 'UNICO',
            categoria: produtoSelecionadoModal.categoria,
            produto_id: produtoSelecionadoModal.id,
            produto_nome: produtoSelecionadoModal.nome,
            nome: semTamanho
                ? produtoSelecionadoModal.nome
                : `${produtoSelecionadoModal.nome} - (${tamSalvo})${sufixoBorda}`,
            tamanho: tamSalvo,
            borda: bordaSelecionadaModal || null,
            borda_valor: precoBorda,
            sabores: [produtoSelecionadoModal.nome],
            quantidade: 1,
            preco_unitario: precoUnitario,
            subtotal: precoUnitario
        });
        fecharModalProduto();
        rolarParaComanda();
        return;
    }

    const saboresEscolhidos = obterSaboresSelecionadosModal();
    if (!saboresEscolhidos.length) {
        return alert('Selecione pelo menos 1 sabor.');
    }

    const catBordas = obterCategoriaAtivaParaBordas(saboresEscolhidos);
    const precoBase = calcularPrecoDoisSabores(saboresEscolhidos, 'G');
    const precoBorda = obterPrecoBorda(catBordas, bordaSelecionadaModal, 'G');
    const precoUnitario = Number((precoBase + precoBorda).toFixed(2));
    const nomesSabores = saboresEscolhidos.map((s) => s.nome);

    adicionarItemNaComanda({
        tipo_item: 'DOIS_SABORES',
        categoria: catBordas,
        produto_id: produtoSelecionadoModal.id,
        produto_nome: nomesSabores.join(' / '),
        nome: `${nomesSabores.join(' / ')} (G)`,
        tamanho: 'G',
        borda: bordaSelecionadaModal || null,
        borda_valor: precoBorda,
        sabores: nomesSabores,
        quantidade: 1,
        preco_unitario: precoUnitario,
        subtotal: precoUnitario
    });

    fecharModalProduto();
    rolarParaComanda();
};

// ==========================================
// 6. FORMATACAO DE ITENS (EMPILHADO + SEM TAMANHO EM BEBIDAS/YAKISOBA)
// ==========================================
function obterCategoriaItem(item) {
    if (item && item.categoria) return item.categoria;
    const prod = (item && item.produto_id)
        ? todosProdutos.find((p) => Number(p.id) === Number(item.produto_id))
        : null;
    return (prod && prod.categoria) || '';
}

function ehItemDoisSabores(item) {
    if (!item || typeof item !== 'object') return false;
    if (item.tipo_item === 'DOIS_SABORES') return true;
    if (Array.isArray(item.sabores) && item.sabores.length >= 2) return true;
    return false;
}

function obterSaboresItem(item) {
    if (Array.isArray(item && item.sabores) && item.sabores.length) {
        return item.sabores.map((s) => String(s).trim()).filter(Boolean);
    }
    const bruto = String((item && (item.produto_nome || item.nome)) || '');
    if (bruto.includes('/')) {
        return bruto
            .replace(/\s*\([GM]\)\s*/gi, '')
            .split('/')
            .map((s) => s.trim())
            .filter(Boolean);
    }
    return bruto ? [bruto] : [];
}

function obterNomeItemCupom(item) {
    if (!item || typeof item !== 'object') return 'Item';

    const produtoCatalogo = item.produto_id
        ? todosProdutos.find((p) => Number(p.id) === Number(item.produto_id))
        : null;

    const categoria = obterCategoriaItem(item);
    const semTamanho = ehCategoriaSemTamanho(categoria);

    let nomeBase = String(item.nome || item.produto_nome || '').trim();
    const nomeCatalogo = String((produtoCatalogo && produtoCatalogo.nome) || '').trim();

    if (/^(2L|1L|1,5L|600ML|350ML|LATA)$/i.test(nomeBase) && nomeCatalogo) {
        nomeBase = nomeCatalogo;
    } else if (!nomeBase && nomeCatalogo) {
        nomeBase = nomeCatalogo;
    } else if (nomeCatalogo && nomeBase && !normalizarTexto(nomeBase).includes(normalizarTexto(nomeCatalogo)) && nomeBase.length <= 6) {
        nomeBase = `${nomeCatalogo} ${nomeBase}`;
    }

    if (semTamanho) {
        nomeBase = nomeBase
            .replace(/\s*-\s*\([GM]\)/gi, '')
            .replace(/\s*\([GM]\)/gi, '')
            .trim();
    }

    return nomeBase || 'Item';
}

function montarLinhasItemDetalhado(item) {
    const qtd = item.quantidade || 1;
    const subtotal = formatarMoeda(item.subtotal || item.preco_unitario || 0);
    const borda = item.borda ? String(item.borda).trim() : '';
    const categoria = obterCategoriaItem(item);
    const semTamanho = ehCategoriaSemTamanho(categoria);

    if (ehItemDoisSabores(item)) {
        const tam = item.tamanho || 'G';
        const sabores = obterSaboresItem(item);
        const linhas = [`${qtd}x - (${tam})`];

        if (sabores.length === 1) {
            linhas.push(`1/2 ${sabores[0]}`);
        } else {
            sabores.slice(0, 2).forEach((sabor) => {
                linhas.push(`1/2 ${sabor}`);
            });
        }

        if (borda) {
            linhas.push(`Borda: ${borda}`);
        }
        linhas.push(`Subtotal: ${subtotal}`);
        return linhas;
    }

    const nomeCompleto = obterNomeItemCupom(item);

    if (semTamanho) {
        const linhas = [`${qtd}x ${nomeCompleto}`];
        if (borda) linhas.push(`Borda: ${borda}`);
        linhas.push(`Subtotal: ${subtotal}`);
        return linhas;
    }

    const matchTam = nomeCompleto.match(/\(([GM])\)/i);
    const tam = item.tamanho || (matchTam ? matchTam[1].toUpperCase() : 'G');
    const saborLimpo = nomeCompleto
        .replace(/\s*\+\s*Borda\s+.*/i, '')
        .replace(/\s*-\s*\([GM]\)/gi, '')
        .replace(/\s*\([GM]\)/gi, '')
        .trim();

    const linhas = [
        `${qtd}x - (${tam})`,
        saborLimpo || nomeCompleto
    ];

    if (borda) linhas.push(`Borda: ${borda}`);
    linhas.push(`Subtotal: ${subtotal}`);
    return linhas;
}

function formatarItensComanda(cmd) {
    if (!Array.isArray(cmd.itens) || !cmd.itens.length) return 'Sem itens';
    return cmd.itens
        .map((item) => montarLinhasItemDetalhado(item).join(' | '))
        .join('  ///  ');
}

// ==========================================
// 7. CARRINHO / COMANDA ATUAL
// ==========================================
function adicionarItemNaComanda(novoItem) {
    const chaveNova = JSON.stringify({
        tipo: novoItem.tipo_item || 'UNICO',
        tam: novoItem.tamanho || '',
        sabores: obterSaboresItem(novoItem).map(normalizarTexto),
        borda: normalizarTexto(novoItem.borda || ''),
        nome: normalizarTexto(novoItem.nome || '')
    });

    const existente = carrinho.find((item) => {
        const chaveItem = JSON.stringify({
            tipo: item.tipo_item || 'UNICO',
            tam: item.tamanho || '',
            sabores: obterSaboresItem(item).map(normalizarTexto),
            borda: normalizarTexto(item.borda || ''),
            nome: normalizarTexto(item.nome || '')
        });
        return chaveItem === chaveNova && Number(item.preco_unitario) === Number(novoItem.preco_unitario);
    });

    if (existente) {
        existente.quantidade += 1;
        existente.subtotal = Number((existente.quantidade * existente.preco_unitario).toFixed(2));
    } else {
        carrinho.push(novoItem);
    }

    renderizarCarrinho();
}

function obterTaxaEntregaDigitada() {
    if (modalidadePedido !== 'Entrega') return 0;
    const el = document.getElementById('taxa-entrega');
    const raw = el ? parseFloat(el.value) : 0;
    if (!Number.isFinite(raw) || raw < 0) return 0;
    return Number(raw.toFixed(2));
}

window.alterarModalidade = function (tipo) {
    modalidadePedido = tipo;

    const btnRetirada = document.getElementById('btn-retirada');
    const btnEntrega = document.getElementById('btn-entrega');
    const btnMesa = document.getElementById('btn-mesa');
    if (btnRetirada) btnRetirada.classList.toggle('ativo', tipo === 'Retirada');
    if (btnEntrega) btnEntrega.classList.toggle('ativo', tipo === 'Entrega');
    if (btnMesa) btnMesa.classList.toggle('ativo', tipo === 'Mesa');

    const campoTelefone = document.getElementById('campo-telefone');
    const campoEndereco = document.getElementById('campo-endereco');
    const campoTaxa = document.getElementById('campo-taxa-entrega');

    if (tipo === 'Mesa') {
        if (campoTelefone) campoTelefone.style.display = 'none';
        if (campoEndereco) campoEndereco.style.display = 'none';
        if (campoTaxa) campoTaxa.style.display = 'none';
    } else if (tipo === 'Entrega') {
        if (campoTelefone) campoTelefone.style.display = 'block';
        if (campoEndereco) campoEndereco.style.display = 'block';
        if (campoTaxa) campoTaxa.style.display = 'block';
    } else {
        if (campoTelefone) campoTelefone.style.display = 'block';
        if (campoEndereco) campoEndereco.style.display = 'none';
        if (campoTaxa) campoTaxa.style.display = 'none';
    }

    renderizarCarrinho();
};

function renderizarCarrinho() {
    const container = document.getElementById('itens-carrinho');
    const subtotalEl = document.getElementById('subtotal-carrinho');
    const linhaTaxaEl = document.getElementById('linha-taxa-resumo');
    const taxaValorEl = document.getElementById('taxa-resumo-valor');
    const totalEl = document.getElementById('total-carrinho');

    const subtotalItens = carrinho.reduce((acc, item) => acc + Number(item.subtotal || 0), 0);
    const taxaEntrega = obterTaxaEntregaDigitada();
    const totalGeral = Number((subtotalItens + taxaEntrega).toFixed(2));

    if (subtotalEl) subtotalEl.textContent = formatarMoeda(subtotalItens);
    if (linhaTaxaEl) linhaTaxaEl.style.display = modalidadePedido === 'Entrega' ? 'flex' : 'none';
    if (taxaValorEl) taxaValorEl.textContent = formatarMoeda(taxaEntrega);
    if (totalEl) totalEl.textContent = formatarMoeda(totalGeral);

    if (!container) return;

    if (!carrinho.length) {
        container.innerHTML = '<p class="carrinho-vazio">Seu carrinho esta vazio.</p>';
        return;
    }

    container.innerHTML = carrinho
        .map((item, idx) => {
            const linhas = montarLinhasItemDetalhado(item)
                .map((linha) => `<span class="linha-item-carrinho">${linha}</span>`)
                .join('');
            return `
                <div class="item-carrinho">
                    <div class="item-carrinho-corpo">${linhas}</div>
                    <button type="button" onclick="removerItemCarrinho(${idx})">Remover</button>
                </div>
            `;
        })
        .join('');
}

window.removerItemCarrinho = function (index) {
    carrinho.splice(index, 1);
    renderizarCarrinho();
};

function obterTelefoneDigitado() {
    if (modalidadePedido === 'Mesa') return '';
    const el = document.getElementById('cliente-telefone');
    return el ? String(el.value || '').trim() : '';
}

function obterTelefoneComanda(cmd) {
    if (normalizarTexto(cmd && cmd.tipo_pedido) === 'MESA') return '';
    return String((cmd && (cmd.cliente_telefone || cmd.telefone || cmd.whatsapp)) || '').trim();
}

function obterTaxaEntregaComanda(cmd) {
    const val = Number((cmd && (cmd.taxa_entrega !== undefined ? cmd.taxa_entrega : cmd.taxaEntrega)) || 0);
    if (!Number.isFinite(val) || val < 0) return 0;
    return Number(val.toFixed(2));
}

window.enviarComanda = async function () {
    if (!carrinho.length) {
        return alert('Adicione pelo menos um item a comanda antes de enviar.');
    }
    if (!supabaseClient) {
        return alert('Supabase nao inicializado.');
    }

    const clienteNome = (document.getElementById('cliente-nome')?.value || '').trim();
    const clienteTelefone = obterTelefoneDigitado();
    const clienteEndereco = (document.getElementById('cliente-endereco')?.value || '').trim();
    const taxaEntrega = obterTaxaEntregaDigitada();
    const formaPagamento = document.getElementById('forma-pagamento')?.value || 'PIX';
    const observacoes = (document.getElementById('observacoes-pedido')?.value || '').trim();

    if (!clienteNome) return alert('Informe o nome do cliente.');
    if (modalidadePedido === 'Entrega' && !clienteEndereco) return alert('Informe o endereco para entrega.');

    const itensNormalizados = carrinho.map((item) => ({
        ...item,
        nome: obterNomeItemCupom(item)
    }));

    const subtotalItens = itensNormalizados.reduce((acc, item) => acc + Number(item.subtotal || 0), 0);
    const total = Number((subtotalItens + taxaEntrega).toFixed(2));

    let enderecoFinal = 'Retirada no local';
    if (modalidadePedido === 'Entrega') enderecoFinal = clienteEndereco;
    if (modalidadePedido === 'Mesa') enderecoFinal = 'Consumo na mesa';

    const novaComanda = {
        cliente_nome: clienteNome,
        cliente_telefone: modalidadePedido === 'Mesa' ? null : (clienteTelefone || null),
        tipo_pedido: modalidadePedido,
        endereco: enderecoFinal,
        taxa_entrega: modalidadePedido === 'Entrega' ? taxaEntrega : 0,
        forma_pagamento: formaPagamento,
        observacoes: observacoes || null,
        itens: itensNormalizados,
        total,
        status: 'Novo'
    };

    const { data, error } = await supabaseClient.from('comandas').insert([novaComanda]).select();
    if (error) {
        console.error('Erro ao salvar comanda:', error);
        return alert('Erro ao salvar comanda: ' + error.message);
    }

    const retornoBanco = (Array.isArray(data) && data[0]) ? data[0] : {};
    const comandaSalva = {
        ...novaComanda,
        ...retornoBanco,
        id: retornoBanco.id !== undefined ? retornoBanco.id : 'NOVO',
        created_at: retornoBanco.created_at || new Date().toISOString()
    };

    alert('Comanda lancada com sucesso!');
    carrinho = [];
    ['cliente-nome', 'cliente-telefone', 'cliente-endereco', 'observacoes-pedido'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    const taxaEl = document.getElementById('taxa-entrega');
    if (taxaEl) taxaEl.value = '0';
    renderizarCarrinho();

    await imprimirComandaPorModalidade(comandaSalva, { silenciosoSemImpressora: true });
};

// ==========================================
// 8. PAINEL ADMIN (PRODUTOS + BORDAS + PEDIDOS)
// ==========================================
window.alternarAbaAdmin = function (nomeAba) {
    document.querySelectorAll('.aba-admin').forEach((btn) => {
        btn.classList.toggle('ativa', btn.dataset.abaAdmin === nomeAba);
    });

    const mapaSecoes = {
        produtos: 'sec-admin-produtos',
        pedidos: 'sec-admin-pedidos',
        relatorio: 'sec-admin-relatorio',
        entregas: 'sec-admin-entregas'
    };

    Object.entries(mapaSecoes).forEach(([chave, idSecao]) => {
        const el = document.getElementById(idSecao);
        if (el) el.classList.toggle('ativa', chave === nomeAba);
    });

    if (nomeAba === 'produtos') {
        renderizarTop30Admin();
        renderizarListaAdmin();
        renderizarListaBordasAdmin();
    }
    if (nomeAba === 'pedidos') renderizarPedidosAdmin();
    if (nomeAba === 'relatorio') renderizarRelatorioVendas();
    if (nomeAba === 'entregas') renderizarEntregasAdmin();
};

function configurarFormularioBordasAdmin() {
    const form = document.getElementById('form-borda');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const idRaw = (document.getElementById('borda-id')?.value || '').trim();
        const nome = (document.getElementById('borda-nome')?.value || '').trim();
        const preco_g = parseFloat(document.getElementById('borda-preco-g')?.value);
        const preco_m = parseFloat(document.getElementById('borda-preco-m')?.value);

        if (!nome) return alert('Informe o nome da borda.');
        if (!Number.isFinite(preco_g) || preco_g < 0 || !Number.isFinite(preco_m) || preco_m < 0) {
            return alert('Informe valores validos para G e M.');
        }

        const payload = { nome, preco_g: Number(preco_g.toFixed(2)), preco_m: Number(preco_m.toFixed(2)), disponivel: true };

        if (supabaseClient) {
            const res = idRaw
                ? await supabaseClient.from('bordas').update(payload).eq('id', Number(idRaw)).select()
                : await supabaseClient.from('bordas').insert([payload]).select();

            if (!res.error) {
                limparFormularioBorda();
                await carregarBordas();
                renderizarListaBordasAdmin();
                alert('Borda salva com sucesso!');
                return;
            }
            console.warn('Fallback localStorage para bordas:', res.error.message);
        }

        if (idRaw) {
            todasBordas = todasBordas.map((b) => Number(b.id) === Number(idRaw) ? { ...b, ...payload } : b);
        } else {
            const novoId = todasBordas.reduce((max, b) => Math.max(max, Number(b.id || 0)), 0) + 1;
            todasBordas.push({ id: novoId, ...payload });
        }
        try { localStorage.setItem(STORAGE_BORDAS_KEY, JSON.stringify(todasBordas)); } catch (_) {}
        limparFormularioBorda();
        renderizarListaBordasAdmin();
        alert('Borda salva com sucesso!');
    });
}

window.limparFormularioBorda = function () {
    const form = document.getElementById('form-borda');
    if (form) form.reset();
    const idEl = document.getElementById('borda-id');
    if (idEl) idEl.value = '';
};

window.editarBordaAdmin = function (id) {
    const b = todasBordas.find((item) => Number(item.id) === Number(id));
    if (!b) return;
    document.getElementById('borda-id').value = b.id;
    document.getElementById('borda-nome').value = b.nome || '';
    document.getElementById('borda-preco-g').value = b.preco_g ?? '';
    document.getElementById('borda-preco-m').value = b.preco_m ?? '';
};

window.excluirBordaAdmin = async function (id) {
    if (!confirm('Deseja realmente excluir esta borda?')) return;

    if (supabaseClient) {
        const { error } = await supabaseClient.from('bordas').delete().eq('id', Number(id));
        if (!error) {
            await carregarBordas();
            renderizarListaBordasAdmin();
            return;
        }
    }

    todasBordas = todasBordas.filter((b) => Number(b.id) !== Number(id));
    try { localStorage.setItem(STORAGE_BORDAS_KEY, JSON.stringify(todasBordas)); } catch (_) {}
    renderizarListaBordasAdmin();
};

function renderizarListaBordasAdmin() {
    const lista = document.getElementById('lista-bordas-admin');
    if (!lista) return;

    if (!todasBordas.length) {
        lista.innerHTML = '<p>Nenhuma borda cadastrada ainda.</p>';
        return;
    }

    lista.innerHTML = todasBordas
        .map((b) => `
            <div class="item-admin">
                <div>
                    <strong>${b.nome}</strong>
                    <span>G: ${formatarMoeda(b.preco_g)} | M: ${formatarMoeda(b.preco_m)}</span>
                </div>
                <div class="acoes-admin">
                    <button type="button" onclick="editarBordaAdmin(${b.id})">Editar</button>
                    <button type="button" onclick="excluirBordaAdmin(${b.id})">Excluir</button>
                </div>
            </div>
        `)
        .join('');
}

function renderizarTop30Admin() {
    const container = document.getElementById('grid-top30-admin');
    if (!container) return;

    const linhas = [];
    for (let pos = 1; pos <= LIMITE_TOP_POSICOES; pos++) {
        const atual = todosProdutos.find((p) => Number(p.ordem) === pos);
        const selecionado = atual ? String(atual.id) : '';
        const opcoesHtml = ['<option value="">- Vazio -</option>']
            .concat(
                todosProdutos.map((p) => {
                    const isSelected = String(p.id) === selecionado ? ' selected' : '';
                    return `<option value="${p.id}"${isSelected}>${p.nome} (${p.categoria || ''})</option>`;
                })
            )
            .join('');

        linhas.push(`
            <div class="linha-top30">
                <span class="badge-pos">${pos}o</span>
                <select class="select-top30" data-pos="${pos}">${opcoesHtml}</select>
            </div>
        `);
    }

    container.innerHTML = linhas.join('');
}

window.salvarTop30PosicoesAdmin = async function () {
    if (!supabaseClient) return;
    const selects = Array.from(document.querySelectorAll('.select-top30'));
    if (!selects.length) return;

    const mapaPosicoes = new Map();
    for (const sel of selects) {
        const pos = Number(sel.dataset.pos);
        const prodId = sel.value ? Number(sel.value) : null;
        if (prodId) {
            if (mapaPosicoes.has(prodId)) {
                return alert(`Produto repetido nas posicoes ${mapaPosicoes.get(prodId)}o e ${pos}o.`);
            }
            mapaPosicoes.set(prodId, pos);
        }
    }

    for (const prod of todosProdutos) {
        const novaOrdem = mapaPosicoes.has(Number(prod.id))
            ? mapaPosicoes.get(Number(prod.id))
            : (Number(prod.ordem) >= 1 && Number(prod.ordem) <= LIMITE_TOP_POSICOES ? 999 : (Number(prod.ordem) || 999));

        if (Number(prod.ordem || 999) !== novaOrdem) {
            const { error } = await supabaseClient.from('produtos').update({ ordem: novaOrdem }).eq('id', prod.id);
            if (error) return alert('Erro ao salvar posicoes: ' + error.message);
        }
    }

    await carregarProdutos();
    renderizarTop30Admin();
    renderizarListaAdmin();
    alert('Top 30 salvo com sucesso!');
};

function configurarFormularioAdmin() {
    const form = document.getElementById('form-produto');
    if (!form || !supabaseClient) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const id = (document.getElementById('prod-id')?.value || '').trim();
        const categoria = (document.getElementById('prod-categoria')?.value || '').trim();
        const nome = (document.getElementById('prod-nome')?.value || '').trim();
        const descricao = (document.getElementById('prod-descricao')?.value || '').trim();
        const ordemDigitada = parseInt(document.getElementById('prod-ordem')?.value, 10);
        const ordem = Number.isFinite(ordemDigitada) && ordemDigitada >= 1 && ordemDigitada <= LIMITE_TOP_POSICOES
            ? ordemDigitada
            : 999;
        const precoG = parseFloat(document.getElementById('prod-preco-g')?.value) || null;
        const precoM = parseFloat(document.getElementById('prod-preco-m')?.value) || null;
        const precoDigitado = parseFloat(document.getElementById('prod-preco')?.value) || null;
        const precoUnico = precoDigitado || precoG || precoM || 0;
        const max_sabores = parseInt(document.getElementById('prod-max-sabores')?.value, 10) || 1;
        const arquivoFoto = document.getElementById('prod-foto')?.files?.[0] || null;
        let imagem_url = (document.getElementById('prod-imagem-atual')?.value || '').trim() || null;

        if (!nome) return alert('Informe o nome do produto.');
        if (!precoG && !precoM && !precoUnico) return alert('Informe pelo menos um preco.');

        if (arquivoFoto) {
            const nomeLimpo = arquivoFoto.name.replace(/[^a-zA-Z0-9._-]/g, '_');
            const nomeArquivo = `${Date.now()}_${nomeLimpo}`;
            const { error: uploadError } = await supabaseClient.storage.from('cardapio').upload(nomeArquivo, arquivoFoto);
            if (uploadError) return alert('Erro no upload da foto: ' + uploadError.message);
            const { data: publicUrlData } = supabaseClient.storage.from('cardapio').getPublicUrl(nomeArquivo);
            imagem_url = (publicUrlData && publicUrlData.publicUrl) || null;
        }

        const dadosProduto = {
            categoria,
            nome,
            descricao,
            ordem,
            preco: precoUnico,
            preco_g: precoG,
            preco_m: precoM,
            max_sabores,
            permite_sabores: max_sabores > 1,
            imagem_url,
            disponivel: true
        };

        const resultado = id
            ? await supabaseClient.from('produtos').update(dadosProduto).eq('id', id).select()
            : await supabaseClient.from('produtos').insert([dadosProduto]).select();

        if (resultado.error) return alert('Erro ao salvar produto: ' + resultado.error.message);

        limparFormularioAdmin();
        await carregarProdutos();
        renderizarTop30Admin();
        renderizarListaAdmin();
        alert('Produto salvo com sucesso!');
    });
}

window.limparFormularioAdmin = function () {
    const form = document.getElementById('form-produto');
    if (form) form.reset();
    ['prod-id', 'prod-ordem', 'prod-imagem-atual'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
};

window.editarProdutoAdmin = function (id) {
    const prod = todosProdutos.find((p) => Number(p.id) === Number(id));
    if (!prod) return;
    alternarAbaAdmin('produtos');
    document.getElementById('prod-id').value = prod.id;
    document.getElementById('prod-categoria').value = prod.categoria || '';
    document.getElementById('prod-nome').value = prod.nome || '';
    document.getElementById('prod-descricao').value = prod.descricao || '';
    const ord = obterOrdemProduto(prod);
    document.getElementById('prod-ordem').value = ord >= 1 && ord <= LIMITE_TOP_POSICOES ? String(ord) : '';
    document.getElementById('prod-preco-g').value = prod.preco_g ?? '';
    document.getElementById('prod-preco-m').value = prod.preco_m ?? '';
    document.getElementById('prod-preco').value = prod.preco ?? '';
    document.getElementById('prod-max-sabores').value = prod.max_sabores || 1;
    document.getElementById('prod-imagem-atual').value = prod.imagem_url || '';
};

window.excluirProdutoAdmin = async function (id) {
    if (!supabaseClient || !confirm('Deseja realmente excluir este produto?')) return;
    const { error } = await supabaseClient.from('produtos').delete().eq('id', id);
    if (error) return alert('Erro ao excluir: ' + error.message);
    await carregarProdutos();
    renderizarTop30Admin();
    renderizarListaAdmin();
};

function renderizarListaAdmin() {
    const lista = document.getElementById('lista-produtos-admin');
    if (!lista) return;
    if (!todosProdutos.length) {
        lista.innerHTML = '<p>Nenhum produto cadastrado ainda.</p>';
        return;
    }

    lista.innerHTML = todosProdutos
        .map((prod) => {
            const ord = obterOrdemProduto(prod);
            const rotuloOrdem = ord >= 1 && ord <= LIMITE_TOP_POSICOES ? `${ord}o lugar` : 'Apos 30o';
            const precoLabel = ehCategoriaSemTamanho(prod.categoria)
                ? formatarMoeda(prod.preco || prod.preco_g || prod.preco_m)
                : `G: ${formatarMoeda(prod.preco_g || prod.preco)}`;
            return `
                <div class="item-admin">
                    <div>
                        <strong>[${rotuloOrdem}] ${prod.nome}</strong>
                        <span>${prod.categoria} - ${precoLabel}</span>
                    </div>
                    <div class="acoes-admin">
                        <button type="button" onclick="editarProdutoAdmin(${prod.id})">Editar</button>
                        <button type="button" onclick="excluirProdutoAdmin(${prod.id})">Excluir</button>
                    </div>
                </div>
            `;
        })
        .join('');
}

async function carregarComandasAdmin() {
    if (!supabaseClient) return;
    const { data, error } = await supabaseClient
        .from('comandas')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300);

    if (error) {
        const container = document.getElementById('lista-comandas-admin');
        if (container) container.innerHTML = `<p>Erro ao carregar pedidos: ${error.message}</p>`;
        return;
    }

    todasComandas = data || [];
    renderizarPedidosAdmin();
    renderizarRelatorioVendas();
    renderizarEntregasAdmin();
}

function criarCardComandaHTML(cmd, opcoes = {}) {
    const { mostrarVisualizar = false } = opcoes;
    const tipoNorm = normalizarTexto(cmd.tipo_pedido);
    const isMesa = tipoNorm === 'MESA';
    const isEntrega = tipoNorm.includes('ENTREGA');
    const telefone = obterTelefoneComanda(cmd);
    const taxaEntrega = isEntrega ? obterTaxaEntregaComanda(cmd) : 0;

    return `
        <div class="card-comanda">
            <div class="card-comanda-info">
                <strong>#${cmd.id} - ${cmd.cliente_nome || 'Cliente'}</strong>
                <p>Data: ${formatarDataHoraBR(cmd.created_at)} | Modalidade: <b>${cmd.tipo_pedido || 'Retirada'}</b> | Pagamento: ${cmd.forma_pagamento || '-'}</p>
                <p>Status: <b>${cmd.status || 'Novo'}</b> | Itens: ${formatarItensComanda(cmd)}</p>
                ${isEntrega && taxaEntrega > 0 ? `<p><small>Taxa de Entrega: ${formatarMoeda(taxaEntrega)}</small></p>` : ''}
                ${!isMesa && telefone ? `<small>Tel: ${telefone}</small>` : ''}
                ${!isMesa && cmd.endereco ? `<small> - Endereco: ${cmd.endereco}</small>` : ''}
                ${cmd.observacoes ? `<p><small>Obs: ${cmd.observacoes}</small></p>` : ''}
            </div>
            <div class="comanda-total">
                <strong>${formatarMoeda(cmd.total)}</strong>
                <select onchange="atualizarStatusComanda(${cmd.id}, this.value)">
                    <option value="Novo" ${cmd.status === 'Novo' ? 'selected' : ''}>Novo</option>
                    <option value="Preparando" ${cmd.status === 'Preparando' ? 'selected' : ''}>Preparando</option>
                    <option value="Saiu para entrega" ${cmd.status === 'Saiu para entrega' ? 'selected' : ''}>Saiu para entrega</option>
                    <option value="Concluido" ${cmd.status === 'Concluido' ? 'selected' : ''}>Concluido</option>
                </select>
                <div class="acoes-comanda">
                    ${mostrarVisualizar ? `<button type="button" class="btn-acao-cmd" onclick="visualizarComanda(${cmd.id})">Visualizar</button>` : ''}
                    <button type="button" class="btn-acao-cmd btn-imprimir-cmd" onclick="imprimirComandaRP80(${cmd.id})">Reimprimir / RP80</button>
                    <button type="button" class="btn-acao-cmd btn-excluir-cmd" onclick="excluirComanda(${cmd.id})">Excluir</button>
                </div>
            </div>
        </div>
    `;
}

function renderizarPedidosAdmin() {
    const container = document.getElementById('lista-comandas-admin');
    if (!container) return;
    container.innerHTML = todasComandas.length
        ? todasComandas.map((cmd) => criarCardComandaHTML(cmd, { mostrarVisualizar: true })).join('')
        : '<p>Nenhum pedido registrado ainda.</p>';
}

function renderizarRelatorioVendas() {
    const container = document.getElementById('lista-relatorio-vendas');
    const resumoEl = document.getElementById('resumo-relatorio');
    if (!container) return;

    const diaFiltro = (document.getElementById('filtro-relatorio-dia')?.value || '').trim();
    const mesFiltro = (document.getElementById('filtro-relatorio-mes')?.value || '').trim();

    const filtradas = todasComandas.filter((cmd) => {
        const chaveDia = obterChaveDiaLocal(cmd.created_at);
        const chaveMes = obterChaveMesLocal(cmd.created_at);
        if (diaFiltro && chaveDia !== diaFiltro) return false;
        if (!diaFiltro && mesFiltro && chaveMes !== mesFiltro) return false;
        return true;
    });

    const totalFaturado = filtradas.reduce((acc, cmd) => acc + Number(cmd.total || 0), 0);
    if (resumoEl) {
        const rotulo = diaFiltro ? `Dia ${formatarDiaBR(diaFiltro)}` : (mesFiltro ? `Mes ${mesFiltro}` : 'Todo o periodo');
        resumoEl.innerHTML = `
            <div class="card-resumo"><span>Periodo</span><strong>${rotulo}</strong></div>
            <div class="card-resumo"><span>Vendas / Pedidos</span><strong>${filtradas.length}</strong></div>
            <div class="card-resumo"><span>Total em Vendas</span><strong>${formatarMoeda(totalFaturado)}</strong></div>
        `;
    }

    container.innerHTML = filtradas.length
        ? filtradas.map((cmd) => criarCardComandaHTML(cmd, { mostrarVisualizar: true })).join('')
        : '<p>Nenhuma venda encontrada.</p>';
}

window.limparFiltrosRelatorio = function () {
    const d = document.getElementById('filtro-relatorio-dia');
    const m = document.getElementById('filtro-relatorio-mes');
    if (d) d.value = '';
    if (m) m.value = '';
    renderizarRelatorioVendas();
};

function renderizarEntregasAdmin() {
    const container = document.getElementById('lista-entregas-admin');
    if (!container) return;

    const diaFiltro = (document.getElementById('filtro-entrega-dia')?.value || '').trim();
    const busca = normalizarTexto(document.getElementById('filtro-entrega-busca')?.value || '');

    const entregas = todasComandas.filter((cmd) => {
        if (!normalizarTexto(cmd.tipo_pedido).includes('ENTREGA')) return false;
        if (diaFiltro && obterChaveDiaLocal(cmd.created_at) !== diaFiltro) return false;
        if (busca) {
            const alvo = normalizarTexto(`${cmd.cliente_nome || ''} ${cmd.endereco || ''} ${obterTelefoneComanda(cmd)}`);
            if (!alvo.includes(busca)) return false;
        }
        return true;
    });

    if (!entregas.length) {
        container.innerHTML = '<p>Nenhuma entrega encontrada.</p>';
        return;
    }

    const grupos = entregas.reduce((acc, cmd) => {
        const chave = obterChaveDiaLocal(cmd.created_at) || 'sem-data';
        if (!acc[chave]) acc[chave] = [];
        acc[chave].push(cmd);
        return acc;
    }, {});

    container.innerHTML = Object.entries(grupos)
        .map(([chaveDia, listaDia]) => {
            const subtotalDia = listaDia.reduce((soma, c) => soma + Number(c.total || 0), 0);
            return `
                <div class="grupo-dia-entregas">
                    <div class="cabecalho-dia-entrega">
                        <h3>Dia ${formatarDiaBR(chaveDia)} (${listaDia.length} entrega(s))</h3>
                        <strong>Total do dia: ${formatarMoeda(subtotalDia)}</strong>
                    </div>
                    <div class="lista-comandas-admin">
                        ${listaDia.map((cmd) => criarCardComandaHTML(cmd, { mostrarVisualizar: true })).join('')}
                    </div>
                </div>
            `;
        })
        .join('');
}

window.limparFiltrosEntregas = function () {
    const d = document.getElementById('filtro-entrega-dia');
    const b = document.getElementById('filtro-entrega-busca');
    if (d) d.value = '';
    if (b) b.value = '';
    renderizarEntregasAdmin();
};

window.atualizarStatusComanda = async function (id, novoStatus) {
    if (!supabaseClient) return;
    const { error } = await supabaseClient.from('comandas').update({ status: novoStatus }).eq('id', id);
    if (error) return alert('Erro ao atualizar status: ' + error.message);
    await carregarComandasAdmin();
};

window.excluirComanda = async function (id) {
    if (!supabaseClient || !confirm(`Excluir comanda #${id}?`)) return;
    const { error } = await supabaseClient.from('comandas').delete().eq('id', id);
    if (error) return alert('Erro ao excluir: ' + error.message);
    await carregarComandasAdmin();
};

// ==========================================
// 9. CUPOM E IMPRESSAO BLUETOOTH (RP80-PLUS)
// ==========================================
function sanitizarTextoTermico(texto) {
    return String(texto || '')
        .replace(/[\u2013\u2014]/g, '-')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .split('')
        .map((ch) => {
            const code = ch.charCodeAt(0);
            if (code === 10 || code === 13) return ch;
            return (code >= 32 && code <= 126) ? ch : ' ';
        })
        .join('');
}

function quebrarLinhaCupom(texto, largura = 38) {
    const limpo = sanitizarTextoTermico(texto);
    if (limpo.length <= largura) return [limpo];

    const partes = [];
    let atual = limpo;
    while (atual.length > largura) {
        let corte = atual.lastIndexOf(' ', largura);
        if (corte <= 10) corte = largura;
        partes.push(atual.slice(0, corte).trimEnd());
        atual = atual.slice(corte).trimStart();
    }
    if (atual) partes.push(atual);
    return partes;
}

function montarTextoCupomRP80(cmd) {
    const tipoNorm = normalizarTexto(cmd.tipo_pedido);
    const isMesa = tipoNorm === 'MESA';
    const isEntrega = tipoNorm.includes('ENTREGA');
    const telefone = obterTelefoneComanda(cmd);
    const taxaEntrega = isEntrega ? obterTaxaEntregaComanda(cmd) : 0;
    const linhas = [];
    const sepEq = '======================================';
    const sepTr = '--------------------------------------';

    linhas.push(sepEq);
    linhas.push('            LUCCAS PIZZAS             ');
    linhas.push(sepEq);
    linhas.push(`Comanda: #${cmd.id}`);
    linhas.push(`Data: ${formatarDataHoraBR(cmd.created_at)}`);
    linhas.push(`Cliente: ${cmd.cliente_nome || '-'}`);
    if (!isMesa && telefone) linhas.push(`Tel: ${telefone}`);
    linhas.push(`Tipo: ${cmd.tipo_pedido || 'Retirada'}`);
    if (isEntrega && cmd.endereco) linhas.push(...quebrarLinhaCupom(`End: ${cmd.endereco}`, 38));
    linhas.push(`Pagamento: ${cmd.forma_pagamento || '-'}`);
    linhas.push(sepTr);
    linhas.push('ITENS:');

    if (Array.isArray(cmd.itens) && cmd.itens.length) {
        cmd.itens.forEach((item, indice) => {
            if (indice > 0) linhas.push('');
            montarLinhasItemDetalhado(item).forEach((linha) => {
                linhas.push(...quebrarLinhaCupom(linha, 38));
            });
        });
    } else {
        linhas.push('Sem itens listados');
    }

    if (isEntrega) {
        linhas.push(sepTr);
        linhas.push(`Taxa de Entrega: ${formatarMoeda(taxaEntrega)}`);
    }
    if (cmd.observacoes) {
        linhas.push(sepTr);
        linhas.push(...quebrarLinhaCupom(`Obs: ${cmd.observacoes}`, 38));
    }
    linhas.push(sepTr);
    linhas.push(`TOTAL: ${formatarMoeda(cmd.total)}`);
    linhas.push(sepEq);
    linhas.push('');
    return linhas.join('\n');
}

function codificarBytesESCPS(textoCupom) {
    const textoSeguro = sanitizarTextoTermico(textoCupom).replace(/\r?\n/g, '\r\n');
    const bytesTexto = new Uint8Array(textoSeguro.length);
    for (let i = 0; i < textoSeguro.length; i++) {
        bytesTexto[i] = textoSeguro.charCodeAt(i) & 0x7f;
    }

    const cabecalho = new Uint8Array([0x1b, 0x40, 0x1b, 0x74, 0x00, 0x1b, 0x21, 0x00, 0x1b, 0x45, 0x01]);
    const rodape = new Uint8Array([0x1b, 0x45, 0x00, 0x0d, 0x0a, 0x0d, 0x0a, 0x0d, 0x0a, 0x1d, 0x56, 0x42, 0x03]);

    const payload = new Uint8Array(cabecalho.length + bytesTexto.length + rodape.length);
    payload.set(cabecalho, 0);
    payload.set(bytesTexto, cabecalho.length);
    payload.set(rodape, cabecalho.length + bytesTexto.length);
    return payload;
}

function esperarMs(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function salvarSessaoBluetooth(slot, nome) {
    try {
        const atual = JSON.parse(sessionStorage.getItem(STORAGE_BT_KEY) || '{}');
        atual[slot] = { nome, conectadoEm: Date.now() };
        sessionStorage.setItem(STORAGE_BT_KEY, JSON.stringify(atual));
    } catch (_) {}
}

function limparSessaoBluetooth(slot) {
    try {
        const atual = JSON.parse(sessionStorage.getItem(STORAGE_BT_KEY) || '{}');
        delete atual[slot];
        sessionStorage.setItem(STORAGE_BT_KEY, JSON.stringify(atual));
    } catch (_) {}
}

function atualizarBotaoBluetoothUI(slot, conectado) {
    const btn = document.getElementById(slot === 2 ? 'btn-bluetooth-rp80-2' : 'btn-bluetooth-rp80');
    if (!btn) return;
    btn.classList.toggle('conectado', Boolean(conectado));
}

async function obterCaracteristicaEscrita(server) {
    const services = await server.getPrimaryServices();
    for (const service of services) {
        const chars = await service.getCharacteristics();
        for (const ch of chars) {
            if (ch.properties.write || ch.properties.writeWithoutResponse) return ch;
        }
    }
    return null;
}

async function tentarReconectarBluetoothEmSegundoPlano() {
    if (!navigator.bluetooth || !navigator.bluetooth.getDevices) return;
    try {
        const sessao = JSON.parse(sessionStorage.getItem(STORAGE_BT_KEY) || '{}');
        const devicesPermitidos = await navigator.bluetooth.getDevices();
        if (!devicesPermitidos.length) return;

        for (const slot of [1, 2]) {
            const infoSlot = sessao[slot];
            if (!infoSlot) continue;
            const alvo = devicesPermitidos.find((d) => (d.name || '') === infoSlot.nome) || devicesPermitidos[slot - 1];
            if (!alvo) continue;
            const server = await alvo.gatt.connect();
            const ch = await obterCaracteristicaEscrita(server);
            if (!ch) continue;
            impressorasBT[slot].device = alvo;
            impressorasBT[slot].characteristic = ch;
            impressorasBT[slot].nome = alvo.name || (slot === 1 ? 'RP80-PLUS' : 'RP80-PLUS #2');
            alvo.addEventListener('gattserverdisconnected', () => {
                impressorasBT[slot].characteristic = null;
                atualizarBotaoBluetoothUI(slot, false);
            });
            atualizarBotaoBluetoothUI(slot, true);
        }
    } catch (_) {}
}

window.conectarImpressoraBluetooth = async function (slot = 1) {
    const alvoSlot = slot === 2 ? 2 : 1;
    const slotObj = impressorasBT[alvoSlot];

    if (!navigator.bluetooth) {
        return alert('Use Chrome ou Edge em HTTPS para Bluetooth direto.');
    }

    try {
        const device = await navigator.bluetooth.requestDevice({
            acceptAllDevices: true,
            optionalServices: [
                '000018f0-0000-1000-8000-00805f9b34fb',
                'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
                '49535343-fe7d-4ae5-8fa9-9fafd205e455'
            ]
        });

        const server = await device.gatt.connect();
        const ch = await obterCaracteristicaEscrita(server);
        if (!ch) return alert('Nenhuma caracteristica de escrita ESC/POS encontrada.');

        slotObj.device = device;
        slotObj.characteristic = ch;
        slotObj.nome = device.name || (alvoSlot === 1 ? 'RP80-PLUS' : 'RP80-PLUS #2');

        device.addEventListener('gattserverdisconnected', () => {
            slotObj.characteristic = null;
            atualizarBotaoBluetoothUI(alvoSlot, false);
        });

        salvarSessaoBluetooth(alvoSlot, slotObj.nome);
        atualizarBotaoBluetoothUI(alvoSlot, true);
        alert(`Impressora ${alvoSlot} (${slotObj.nome}) conectada!`);
    } catch (err) {
        if (err.name !== 'NotFoundError') {
            limparSessaoBluetooth(alvoSlot);
            alert('Erro Bluetooth: ' + err.message);
        }
    }
};

async function enviarTextoParaSlotBluetooth(slot, textoCupom) {
    const slotObj = impressorasBT[slot];
    if (!slotObj || !slotObj.characteristic || !slotObj.device || !slotObj.device.gatt.connected) {
        throw new Error(`Impressora ${slot} nao conectada`);
    }

    const payload = codificarBytesESCPS(textoCupom);
    for (let i = 0; i < payload.length; i += 96) {
        const fatia = payload.slice(i, i + 96);
        if (slotObj.characteristic.properties.writeWithoutResponse) {
            await slotObj.characteristic.writeValueWithoutResponse(fatia);
        } else {
            await slotObj.characteristic.writeValue(fatia);
        }
        await esperarMs(35);
    }
}

function enviarCupomViaJanelaImpressao(textoCupom) {
    const janela = window.open('', '_blank', 'width=460,height=720');
    if (!janela) return alert('Permita pop-ups para imprimir o cupom.');

    const textoSeguro = sanitizarTextoTermico(textoCupom)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    janela.document.write(`
        <!DOCTYPE html>
        <html lang="pt-BR">
        <head>
            <meta charset="UTF-8">
            <title>Cupom RP80-PLUS</title>
            <style>
                @page { size: 80mm auto; margin: 2mm; }
                body { font-family: 'Courier New', monospace; font-size: 20px; font-weight: 900; color: #000; }
                pre { white-space: pre-wrap; margin: 0; }
            </style>
        </head>
        <body><pre>${textoSeguro}</pre><script>window.onload = () => window.print();<\/script></body>
        </html>
    `);
    janela.document.close();
}

async function imprimirComandaPorModalidade(cmd, opcoes = {}) {
    const { silenciosoSemImpressora = false } = opcoes;
    const textoCupom = montarTextoCupomRP80(cmd);
    const isEntrega = normalizarTexto(cmd.tipo_pedido).includes('ENTREGA');
    const slot1Ok = Boolean(impressorasBT[1].characteristic && impressorasBT[1].device && impressorasBT[1].device.gatt.connected);
    const slot2Ok = Boolean(impressorasBT[2].characteristic && impressorasBT[2].device && impressorasBT[2].device.gatt.connected);

    if (slot1Ok) {
        try {
            await enviarTextoParaSlotBluetooth(1, textoCupom);
            if (isEntrega && slot2Ok) await enviarTextoParaSlotBluetooth(2, textoCupom);
            return;
        } catch (err) {
            console.error('Falha BT:', err);
        }
    }

    if (!silenciosoSemImpressora) enviarCupomViaJanelaImpressao(textoCupom);
}

window.visualizarComanda = function (id) {
    const cmd = todasComandas.find((c) => Number(c.id) === Number(id));
    if (!cmd) return;
    const modal = document.getElementById('modal-comanda');
    document.getElementById('modal-comanda-titulo').textContent = `Comanda #${cmd.id} - ${cmd.cliente_nome || ''}`;
    document.getElementById('cupom-preview').textContent = montarTextoCupomRP80(cmd);
    document.getElementById('btn-imprimir-modal-comanda').onclick = () => imprimirComandaRP80(cmd.id);
    modal.classList.add('ativo');
    modal.style.display = 'flex';
};

window.fecharModalComanda = function () {
    const modal = document.getElementById('modal-comanda');
    if (!modal) return;
    modal.classList.remove('ativo');
    modal.style.display = 'none';
};

window.imprimirComandaRP80 = async function (id) {
    const cmd = todasComandas.find((c) => Number(c.id) === Number(id));
    if (!cmd) return;
    await imprimirComandaPorModalidade(cmd, { silenciosoSemImpressora: false });
};
