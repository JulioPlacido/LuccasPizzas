// ==========================================
// 1. CONFIGURAÇÃO SUPABASE (LUCCAS PIZZAS)
// ==========================================
const SUPABASE_URL = 'https://ofxbuxjljweectdmvznk.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9meGJ1eGpsandlZWN0ZG12em5rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5Njk2NTYsImV4cCI6MjExMjU0NTY1Nn0.bXCw_jZ7l9DpPESvEXANQu-fmPSy_I-7WukyRQAw6qI';

const LIMITE_TOP_POSICOES = 30;
const STORAGE_BT_KEY = 'luccas_pizzas_bt_sessao_v1';
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let todosProdutos = [];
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
// 2. INICIALIZAÇÃO AUTOMÁTICA
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
    atualizarBotaoBluetoothUI(1, false);
    atualizarBotaoBluetoothUI(2, false);
    await tentarReconectarBluetoothEmSegundoPlano();

    await carregarProdutos();

    if (document.getElementById('grid-produtos')) {
        configurarAbas();
        alterarModalidade('Retirada');
        renderizarCatalogo();
        renderizarCarrinho();
    }

    if (document.getElementById('form-produto')) {
        configurarFormularioAdmin();
        renderizarTop30Admin();
        renderizarListaAdmin();
        await carregarComandasAdmin();
    }
});

// ==========================================
// 3. DADOS, ORDENAÇÃO (1º–30º), BORDAS E CÁLCULOS
// ==========================================
function obterOrdemProduto(prod) {
    const val = Number(prod?.ordem);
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
    const { data, error } = await db
        .from('produtos')
        .select('*');

    if (error) {
        console.error('Erro ao carregar produtos:', error);
        todosProdutos = [];
        return;
    }

    todosProdutos = ordenarProdutosParaGrade(data || []);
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

function obterOpcoesBordasPorCategoria(categoria) {
    if (ehPizzaDoce(categoria)) {
        return ['Chocolate', 'Goiabada'];
    }
    if (ehPizzaSalgada(categoria)) {
        return ['Catupiry', 'Cheddar'];
    }
    return [];
}

function obterPrecoBorda(categoria, bordaNome, tamanho = 'G') {
    if (!bordaNome) return 0;
    const tam = tamanho === 'M' ? 'M' : 'G';
    const opcoesValidas = obterOpcoesBordasPorCategoria(categoria);
    if (!opcoesValidas.includes(bordaNome)) return 0;

    if (ehPizzaDoce(categoria)) {
        return tam === 'G' ? 8 : 4;
    }
    if (ehPizzaSalgada(categoria)) {
        return tam === 'G' ? 6 : 4;
    }
    return 0;
}

function obterPrecoPorTamanho(prod, tamanho = 'G') {
    const m = Number(prod.preco_m || 0);
    const g = Number(prod.preco_g || 0);
    const base = Number(prod.preco || 0);

    if (tamanho === 'G' && g > 0) return g;
    if (tamanho === 'M' && m > 0) return m;
    if (g > 0) return g;
    if (m > 0) return m;
    return base;
}

function calcularMetadeTruncada(valor) {
    const num = Number(valor || 0);
    return Math.trunc(num * 50) / 100;
}

function calcularPrecoDoisSabores(saboresSelecionados, tamanho = 'G') {
    if (!saboresSelecionados || saboresSelecionados.length === 0) return 0;

    if (saboresSelecionados.length === 1) {
        const valorInteiro = obterPrecoPorTamanho(saboresSelecionados[0], tamanho);
        return calcularMetadeTruncada(valorInteiro);
    }

    const somaMetades = saboresSelecionados.reduce((soma, sabor) => {
        const valorSaborNoTamanho = obterPrecoPorTamanho(sabor, tamanho);
        return soma + calcularMetadeTruncada(valorSaborNoTamanho);
    }, 0);

    return Number(somaMetades.toFixed(2));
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

// ==========================================
// 4. VITRINE / CATÁLOGO (INDEX.HTML)
// ==========================================
function configurarAbas() {
    const botoesAbas = document.querySelectorAll(
        '.aba-categoria, .tab-categoria, .btn-categoria, [data-categoria], nav button, .categorias button'
    );
    if (!botoesAbas.length) return;

    botoesAbas.forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            botoesAbas.forEach((b) => {
                b.classList.remove('ativa', 'active', 'selecionada');
            });
            btn.classList.add('ativa');

            const valorAba = btn.dataset.categoria || btn.dataset.cat || btn.textContent.trim();
            categoriaAtual = valorAba;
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

            let precoTexto = formatarMoeda(precoUnico);
            if (precoG > 0 && precoM > 0) {
                precoTexto = `G: ${formatarMoeda(precoG)} | M: ${formatarMoeda(precoM)}`;
            } else if (precoG > 0) {
                precoTexto = `G: ${formatarMoeda(precoG)}`;
            } else if (precoM > 0) {
                precoTexto = `M: ${formatarMoeda(precoM)}`;
            }

            const fotoHtml = prod.imagem_url
                ? `<img src="${prod.imagem_url}" alt="${prod.nome}" class="produto-img" loading="lazy">`
                : `<div class="produto-img sem-foto">Sem foto</div>`;

            const temTamanhoG = precoG > 0;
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
// 5. MODAIS: ESCOLHER (G, M + BORDAS) E 2 SABORES (SALGADA/DOCE + BORDAS)
// ==========================================
function definirTamanhoPadrao(prod) {
    if (Number(prod.preco_g || 0) > 0) return 'G';
    if (Number(prod.preco_m || 0) > 0) return 'M';
    return 'G';
}

function obterCategoriaAtivaParaBordas(saboresEscolhidos = []) {
    if (modoModalAtual === 'DOIS_SABORES' && saboresEscolhidos.length) {
        const temDoce = saboresEscolhidos.some((s) => ehPizzaDoce(s.categoria));
        const temSalgada = saboresEscolhidos.some((s) => ehPizzaSalgada(s.categoria));
        if (temDoce && !temSalgada) return 'PIZZAS DOCES';
        if (temSalgada && !temDoce) return 'PIZZAS SALGADAS';
        if (produtoSelecionadoModal && ehPizza(produtoSelecionadoModal.categoria)) {
            return produtoSelecionadoModal.categoria;
        }
        return 'PIZZAS SALGADAS';
    }
    return produtoSelecionadoModal?.categoria || '';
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

    if (bordaSelecionadaModal && !opcoes.includes(bordaSelecionadaModal)) {
        bordaSelecionadaModal = '';
    }

    bloco.style.display = 'block';
    const tam = tamanhoSelecionadoModal === 'M' ? 'M' : 'G';

    const botoes = [
        `
        <button
            type="button"
            class="btn-borda ${bordaSelecionadaModal === '' ? 'ativo' : ''}"
            onclick="selecionarBordaModal('')"
        >
            Sem borda (R$ 0,00)
        </button>
        `
    ].concat(
        opcoes.map((nomeBorda) => {
            const precoBorda = obterPrecoBorda(categoriaRef, nomeBorda, tam);
            return `
                <button
                    type="button"
                    class="btn-borda ${bordaSelecionadaModal === nomeBorda ? 'ativo' : ''}"
                    onclick="selecionarBordaModal('${nomeBorda}')"
                >
                    ${nomeBorda} (${tam}) — ${formatarMoeda(precoBorda)}
                </button>
            `;
        })
    );

    lista.innerHTML = botoes.join('');
}

function renderizarSeletorTamanhos(prod) {
    const containerTam = document.getElementById('modal-tamanhos');
    if (!containerTam) return;

    const precoM = Number(prod.preco_m || 0);
    const precoG = Number(prod.preco_g || 0);
    const precoBase = Number(prod.preco || 0);

    if (modoModalAtual === 'DOIS_SABORES') {
        tamanhoSelecionadoModal = 'G';
        const valorG = precoG > 0 ? precoG : precoBase;
        containerTam.innerHTML = `
            <button
                type="button"
                class="btn-tamanho ativo"
                onclick="selecionarTamanhoModal('G')"
            >
                Tamanho G — 1/2: ${formatarMoeda(calcularMetadeTruncada(valorG))}
            </button>
        `;
        return;
    }

    const opcoes = [];
    if (precoG > 0) {
        opcoes.push({ tam: 'G', rotulo: `Tamanho G — ${formatarMoeda(precoG)}` });
    }
    if (precoM > 0) {
        opcoes.push({ tam: 'M', rotulo: `Tamanho M — ${formatarMoeda(precoM)}` });
    }
    if (!opcoes.length) {
        opcoes.push({ tam: 'G', rotulo: `Padrão — ${formatarMoeda(precoBase)}` });
    }

    containerTam.innerHTML = opcoes
        .map(
            (op) => `
            <button
                type="button"
                class="btn-tamanho ${tamanhoSelecionadoModal === op.tam ? 'ativo' : ''}"
                onclick="selecionarTamanhoModal('${op.tam}')"
            >
                ${op.rotulo}
            </button>
        `
        )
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

    if (titulo) titulo.textContent = `${prod.nome} — Tamanho e Valor`;
    if (desc) desc.textContent = prod.descricao || 'Escolha o tamanho e, se quiser, a borda recheada.';
    if (blocoSabores) blocoSabores.style.display = 'none';

    renderizarSeletorTamanhos(prod);
    renderizarSeletorBordas(prod.categoria);
    atualizarResumoModal();

    if (modal) {
        modal.classList.add('ativo');
        modal.style.display = 'flex';
    } else {
        const valor = obterPrecoPorTamanho(prod, tamanhoSelecionadoModal);
        adicionarItemNaComanda({
            tipo_item: 'UNICO',
            produto_id: prod.id,
            produto_nome: prod.nome,
            nome: `${prod.nome} (${tamanhoSelecionadoModal})`,
            tamanho: tamanhoSelecionadoModal,
            sabores: [prod.nome],
            quantidade: 1,
            preco_unitario: valor,
            subtotal: valor
        });
    }
};

window.abrirModalDoisSabores = function (produtoId) {
    const prod = todosProdutos.find((p) => Number(p.id) === Number(produtoId));
    if (!prod) return;

    if (Number(prod.preco_g || 0) <= 0) {
        return alert('A opção de 2 sabores está disponível apenas para o tamanho G.');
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

    if (titulo) titulo.textContent = `2 Sabores (Tamanho G) — A partir de ${prod.nome}`;
    if (desc) desc.textContent = 'Disponível apenas no tamanho G. Misture salgada e doce se quiser: soma a metade de cada sabor + borda opcional.';
    if (blocoSabores) blocoSabores.style.display = 'block';
    if (instrucao) instrucao.textContent = 'Marque até 2 sabores (salgadas e/ou doces, cada metade vale 50% no tamanho G):';

    renderizarSeletorTamanhos(prod);

    if (listaSabores) {
        const opcoesPizzas = ordenarProdutosParaGrade(
            todosProdutos.filter(
                (p) =>
                    p.disponivel !== false &&
                    ehPizza(p.categoria) &&
                    Number(p.preco_g || 0) > 0
            )
        );

        listaSabores.innerHTML = opcoesPizzas
            .map((item) => {
                const checked = Number(item.id) === Number(prod.id) ? 'checked' : '';
                const metadeItem = formatarMoeda(calcularMetadeTruncada(item.preco_g));
                const tipoTag = ehPizzaDoce(item.categoria) ? 'Doce' : 'Salgada';
                return `
                    <label class="sabor-item">
                        <input
                            type="checkbox"
                            class="check-sabor"
                            value="${item.id}"
                            ${checked}
                            onchange="validarLimiteDoisSabores(); atualizarResumoModal()"
                        >
                        <span>${item.nome} [${tipoTag}] (1/2 G: ${metadeItem})</span>
                    </label>
                `;
            })
            .join('');
    }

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
    tamanhoSelecionadoModal = modoModalAtual === 'DOIS_SABORES' ? 'G' : tam;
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
        alert('Você pode selecionar no máximo 2 sabores.');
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

    const totalMetades = calcularPrecoDoisSabores(listaFinal, 'G');
    const precoBorda = obterPrecoBorda(catBordas, bordaSelecionadaModal, 'G');
    elTotal.textContent = formatarMoeda(Number((totalMetades + precoBorda).toFixed(2)));
};

window.confirmarModalProduto = function () {
    if (!produtoSelecionadoModal) return;

    if (modoModalAtual === 'UNICO') {
        const precoBase = obterPrecoPorTamanho(produtoSelecionadoModal, tamanhoSelecionadoModal);
        const precoBorda = obterPrecoBorda(produtoSelecionadoModal.categoria, bordaSelecionadaModal, tamanhoSelecionadoModal);
        const precoUnitario = Number((precoBase + precoBorda).toFixed(2));
        const sufixoBorda = bordaSelecionadaModal ? ` + Borda ${bordaSelecionadaModal}` : '';

        adicionarItemNaComanda({
            tipo_item: 'UNICO',
            produto_id: produtoSelecionadoModal.id,
            produto_nome: produtoSelecionadoModal.nome,
            nome: `${produtoSelecionadoModal.nome} - (${tamanhoSelecionadoModal})${sufixoBorda}`,
            tamanho: tamanhoSelecionadoModal,
            borda: bordaSelecionadaModal || null,
            borda_valor: precoBorda,
            sabores: [produtoSelecionadoModal.nome],
            quantidade: 1,
            preco_unitario: precoUnitario,
            subtotal: precoUnitario
        });
        fecharModalProduto();
        return;
    }

    const saboresEscolhidos = obterSaboresSelecionadosModal();
    if (!saboresEscolhidos.length) {
        return alert('Selecione pelo menos 1 sabor.');
    }

    const catBordas = obterCategoriaAtivaParaBordas(saboresEscolhidos);
    const precoSomado = calcularPrecoDoisSabores(saboresEscolhidos, 'G');
    const precoBorda = obterPrecoBorda(catBordas, bordaSelecionadaModal, 'G');
    const precoUnitario = Number((precoSomado + precoBorda).toFixed(2));
    const nomesSabores = saboresEscolhidos.map((s) => s.nome);

    adicionarItemNaComanda({
        tipo_item: 'DOIS_SABORES',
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
};

// ==========================================
// 6. FORMATAÇÃO DE ITENS (EMPILHADO 1/2 G)
// ==========================================
function ehItemDoisSabores(item) {
    if (!item || typeof item !== 'object') return false;
    if (item.tipo_item === 'DOIS_SABORES') return true;
    if (Array.isArray(item.sabores) && item.sabores.length >= 2) return true;
    return false;
}

function obterSaboresItem(item) {
    if (Array.isArray(item?.sabores) && item.sabores.length) {
        return item.sabores.map((s) => String(s).trim()).filter(Boolean);
    }
    const bruto = String(item?.produto_nome || item?.nome || '');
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

    const nomeBase = String(item.nome || item.produto_nome || '').trim();
    const nomeCatalogo = String(produtoCatalogo?.nome || '').trim();

    if (/^(2L|1L|1,5L|600ML|350ML|LATA)$/i.test(nomeBase) && nomeCatalogo) {
        return nomeCatalogo;
    }

    if (!nomeBase && nomeCatalogo) {
        return item.tamanho ? `${nomeCatalogo} - (${item.tamanho})` : nomeCatalogo;
    }

    if (nomeCatalogo && nomeBase && !normalizarTexto(nomeBase).includes(normalizarTexto(nomeCatalogo)) && nomeBase.length <= 6) {
        return `${nomeCatalogo} ${nomeBase}`;
    }

    return nomeBase || 'Item';
}

function montarLinhasItemDetalhado(item) {
    const qtd = item.quantidade || 1;
    const subtotal = formatarMoeda(item.subtotal || item.preco_unitario || 0);
    const borda = item.borda ? String(item.borda).trim() : '';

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
        linhas.push(`subtotal: ${subtotal}`);
        return linhas;
    }

    const nomeItem = obterNomeItemCupom(item);
    const temBordaNoNome = normalizarTexto(nomeItem).includes('BORDA');
    const titulo = borda && !temBordaNoNome ? `${nomeItem} + Borda ${borda}` : nomeItem;

    return [
        `${qtd}x ${titulo}`,
        `subtotal: ${subtotal}`
    ];
}

function formatarItensComanda(cmd) {
    if (!Array.isArray(cmd.itens) || !cmd.itens.length) return 'Sem itens';
    return cmd.itens
        .map((item) => montarLinhasItemDetalhado(item).join(' | '))
        .join('  ///  ');
}

// ==========================================
// 7. CARRINHO / COMANDA ATUAL (RETIRADA, ENTREGA + TAXA, MESA)
// ==========================================
function adicionarItemNaComanda(novoItem) {
    const chaveNova = JSON.stringify({
        tipo: novoItem.tipo_item || 'UNICO',
        tam: novoItem.tamanho || 'G',
        sabores: obterSaboresItem(novoItem).map(normalizarTexto),
        borda: normalizarTexto(novoItem.borda || ''),
        nome: normalizarTexto(novoItem.nome || '')
    });

    const existente = carrinho.find((item) => {
        const chaveItem = JSON.stringify({
            tipo: item.tipo_item || 'UNICO',
            tam: item.tamanho || 'G',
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

    const comandaEl = document.getElementById('comanda-atual') || document.getElementById('itens-carrinho');
    if (comandaEl && window.innerWidth < 900) {
        comandaEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
}

function obterTaxaEntregaDigitada() {
    if (modalidadePedido !== 'Entrega') return 0;
    const raw = parseFloat(document.getElementById('taxa-entrega')?.value);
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
    const container =
        document.getElementById('itens-carrinho') ||
        document.getElementById('lista-comanda') ||
        document.getElementById('comanda-itens');
    const subtotalEl = document.getElementById('subtotal-carrinho');
    const linhaTaxaEl = document.getElementById('linha-taxa-resumo');
    const taxaValorEl = document.getElementById('taxa-resumo-valor');
    const totalEl =
        document.getElementById('total-carrinho') ||
        document.getElementById('total-comanda');

    const subtotalItens = carrinho.reduce((acc, item) => acc + Number(item.subtotal || 0), 0);
    const taxaEntrega = obterTaxaEntregaDigitada();
    const totalGeral = Number((subtotalItens + taxaEntrega).toFixed(2));

    if (subtotalEl) subtotalEl.textContent = formatarMoeda(subtotalItens);
    if (linhaTaxaEl) {
        linhaTaxaEl.style.display = modalidadePedido === 'Entrega' ? 'flex' : 'none';
    }
    if (taxaValorEl) taxaValorEl.textContent = formatarMoeda(taxaEntrega);
    if (totalEl) totalEl.textContent = formatarMoeda(totalGeral);

    if (!container) return;

    if (!carrinho.length) {
        container.innerHTML = '<p class="carrinho-vazio">Seu carrinho está vazio.</p>';
        return;
    }

    container.innerHTML = carrinho
        .map((item, idx) => {
            const linhas = montarLinhasItemDetalhado(item)
                .map((linha) => `<span class="linha-item-carrinho">${linha}</span>`)
                .join('');
            return `
                <div class="item-carrinho">
                    <div class="item-carrinho-corpo">
                        ${linhas}
                    </div>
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
    const ids = ['cliente-telefone', 'telefone-cliente', 'telefone', 'whatsapp'];
    for (const id of ids) {
        const el = document.getElementById(id);
        if (el && String(el.value || '').trim()) {
            return String(el.value).trim();
        }
    }
    return '';
}

function obterTelefoneComanda(cmd) {
    if (normalizarTexto(cmd?.tipo_pedido) === 'MESA') return '';
    return String(
        cmd?.cliente_telefone ||
        cmd?.telefone ||
        cmd?.whatsapp ||
        ''
    ).trim();
}

function obterTaxaEntregaComanda(cmd) {
    const val = Number(cmd?.taxa_entrega ?? cmd?.taxaEntrega ?? 0);
    if (!Number.isFinite(val) || val < 0) return 0;
    return Number(val.toFixed(2));
}

window.enviarComanda = async function () {
    if (!carrinho.length) {
        return alert('Adicione pelo menos um item à comanda antes de enviar.');
    }

    const clienteNome = (document.getElementById('cliente-nome')?.value || '').trim();
    const clienteTelefone = obterTelefoneDigitado();
    const clienteEndereco = (document.getElementById('cliente-endereco')?.value || '').trim();
    const taxaEntrega = obterTaxaEntregaDigitada();
    const formaPagamento = document.getElementById('forma-pagamento')?.value || 'PIX';
    const observacoes = (document.getElementById('observacoes-pedido')?.value || '').trim();

    if (!clienteNome) {
        return alert('Informe o nome do cliente.');
    }

    if (modalidadePedido === 'Entrega' && !clienteEndereco) {
        return alert('Informe o endereço para entrega.');
    }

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

    let { data, error } = await db.from('comandas').insert([novaComanda]).select();

    if (error && /taxa_entrega/i.test(error.message || '')) {
        const { taxa_entrega: _ignorar, ...semColunaTaxa } = novaComanda;
        const retry = await db.from('comandas').insert([semColunaTaxa]).select();
        data = retry.data;
        error = retry.error;
    }

    if (error) {
        console.error('Erro ao salvar comanda:', error);
        return alert('Erro ao salvar comanda: ' + error.message);
    }

    const retornoBanco = (Array.isArray(data) && data[0]) ? data[0] : {};
    const comandaSalva = {
        ...novaComanda,
        ...retornoBanco,
        id: retornoBanco.id ?? 'NOVO',
        taxa_entrega: retornoBanco.taxa_entrega ?? novaComanda.taxa_entrega,
        cliente_telefone: retornoBanco.cliente_telefone || novaComanda.cliente_telefone,
        created_at: retornoBanco.created_at || new Date().toISOString()
    };

    if (!todasComandas.some((c) => Number(c.id) === Number(comandaSalva.id))) {
        todasComandas.unshift(comandaSalva);
    }

    alert('Comanda lançada com sucesso!');
    carrinho = [];
    if (document.getElementById('cliente-nome')) document.getElementById('cliente-nome').value = '';
    if (document.getElementById('cliente-telefone')) document.getElementById('cliente-telefone').value = '';
    if (document.getElementById('cliente-endereco')) document.getElementById('cliente-endereco').value = '';
    if (document.getElementById('taxa-entrega')) document.getElementById('taxa-entrega').value = '0';
    if (document.getElementById('observacoes-pedido')) document.getElementById('observacoes-pedido').value = '';
    renderizarCarrinho();

    await imprimirComandaPorModalidade(comandaSalva, { silenciosoSemImpressora: true });
};

// ==========================================
// 8. PAINEL ADMIN: TOP 30, PRODUTOS, PEDIDOS, RELATÓRIO E ENTREGAS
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
        if (el) {
            el.classList.toggle('ativa', chave === nomeAba);
        }
    });

    if (nomeAba === 'produtos') {
        renderizarTop30Admin();
        renderizarListaAdmin();
    }
    if (nomeAba === 'pedidos') renderizarPedidosAdmin();
    if (nomeAba === 'relatorio') renderizarRelatorioVendas();
    if (nomeAba === 'entregas') renderizarEntregasAdmin();
};

function renderizarTop30Admin() {
    const container = document.getElementById('grid-top30-admin');
    if (!container) return;

    const linhas = [];
    for (let pos = 1; pos <= LIMITE_TOP_POSICOES; pos++) {
        const atual = todosProdutos.find((p) => Number(p.ordem) === pos);
        const selecionado = atual ? String(atual.id) : '';
        const opcoesHtml = ['<option value="">— Vazio —</option>']
            .concat(
                todosProdutos.map((p) => {
                    const isSelected = String(p.id) === selecionado ? ' selected' : '';
                    return `<option value="${p.id}"${isSelected}>${p.nome} (${p.categoria || ''})</option>`;
                })
            )
            .join('');

        linhas.push(`
            <div class="linha-top30">
                <span class="badge-pos">${pos}º</span>
                <select class="select-top30" data-pos="${pos}">
                    ${opcoesHtml}
                </select>
            </div>
        `);
    }

    container.innerHTML = linhas.join('');
}

window.salvarTop30PosicoesAdmin = async function () {
    const selects = Array.from(document.querySelectorAll('.select-top30'));
    if (!selects.length) return;

    const mapaPosicoes = new Map();
    for (const sel of selects) {
        const pos = Number(sel.dataset.pos);
        const prodId = sel.value ? Number(sel.value) : null;
        if (prodId) {
            if (mapaPosicoes.has(prodId)) {
                return alert(`O mesmo produto foi escolhido em mais de uma posição (${mapaPosicoes.get(prodId)}º e ${pos}º). Escolha produtos diferentes.`);
            }
            mapaPosicoes.set(prodId, pos);
        }
    }

    try {
        for (const prod of todosProdutos) {
            const novaOrdem = mapaPosicoes.has(Number(prod.id))
                ? mapaPosicoes.get(Number(prod.id))
                : (Number(prod.ordem) >= 1 && Number(prod.ordem) <= LIMITE_TOP_POSICOES ? 999 : (Number(prod.ordem) || 999));

            if (Number(prod.ordem || 999) !== novaOrdem) {
                const { error } = await db
                    .from('produtos')
                    .update({ ordem: novaOrdem })
                    .eq('id', prod.id);
                if (error) throw error;
            }
        }

        await carregarProdutos();
        renderizarTop30Admin();
        renderizarListaAdmin();
        alert('Posições de 1º a 30º lugar salvas com sucesso!');
    } catch (err) {
        console.error('Erro ao salvar Top 30:', err);
        alert('Erro ao salvar posições: ' + err.message);
    }
};

function configurarFormularioAdmin() {
    const form = document.getElementById('form-produto');
    if (!form) return;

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
        if (!categoria) return alert('Selecione a categoria do produto.');
        if (!precoG && !precoM && !precoUnico) return alert('Informe pelo menos um preço (G, M ou Único).');

        if (arquivoFoto) {
            const nomeLimpo = arquivoFoto.name.replace(/[^a-zA-Z0-9._-]/g, '_');
            const nomeArquivo = `${Date.now()}_${nomeLimpo}`;

            const { error: uploadError } = await db.storage
                .from('cardapio')
                .upload(nomeArquivo, arquivoFoto);

            if (uploadError) {
                console.error('Erro no upload da foto:', uploadError);
                return alert('Erro no upload da foto: ' + uploadError.message);
            }

            const { data: publicUrlData } = db.storage
                .from('cardapio')
                .getPublicUrl(nomeArquivo);

            imagem_url = publicUrlData?.publicUrl || null;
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

        let resultado;
        if (id) {
            resultado = await db.from('produtos').update(dadosProduto).eq('id', id).select();
        } else {
            resultado = await db.from('produtos').insert([dadosProduto]).select();
        }

        if (resultado.error) {
            console.error('Erro ao salvar produto:', resultado.error);
            return alert('Erro ao salvar no banco: ' + resultado.error.message);
        }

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
    if (document.getElementById('prod-id')) document.getElementById('prod-id').value = '';
    if (document.getElementById('prod-ordem')) document.getElementById('prod-ordem').value = '';
    if (document.getElementById('prod-imagem-atual')) document.getElementById('prod-imagem-atual').value = '';
};

window.editarProdutoAdmin = function (id) {
    const prod = todosProdutos.find((p) => Number(p.id) === Number(id));
    if (!prod) return;

    alternarAbaAdmin('produtos');
    if (document.getElementById('prod-id')) document.getElementById('prod-id').value = prod.id;
    if (document.getElementById('prod-categoria')) document.getElementById('prod-categoria').value = prod.categoria || '';
    if (document.getElementById('prod-nome')) document.getElementById('prod-nome').value = prod.nome || '';
    if (document.getElementById('prod-descricao')) document.getElementById('prod-descricao').value = prod.descricao || '';
    if (document.getElementById('prod-ordem')) {
        const ord = obterOrdemProduto(prod);
        document.getElementById('prod-ordem').value = ord >= 1 && ord <= LIMITE_TOP_POSICOES ? String(ord) : '';
    }
    if (document.getElementById('prod-preco-g')) document.getElementById('prod-preco-g').value = prod.preco_g ?? '';
    if (document.getElementById('prod-preco-m')) document.getElementById('prod-preco-m').value = prod.preco_m ?? '';
    if (document.getElementById('prod-preco')) document.getElementById('prod-preco').value = prod.preco ?? '';
    if (document.getElementById('prod-max-sabores')) document.getElementById('prod-max-sabores').value = prod.max_sabores || 1;
    if (document.getElementById('prod-imagem-atual')) document.getElementById('prod-imagem-atual').value = prod.imagem_url || '';
};

window.excluirProdutoAdmin = async function (id) {
    if (!confirm('Deseja realmente excluir este produto?')) return;

    const { error } = await db.from('produtos').delete().eq('id', id);
    if (error) {
        console.error('Erro ao excluir produto:', error);
        return alert('Erro ao excluir produto: ' + error.message);
    }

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
            const rotuloOrdem = ord >= 1 && ord <= LIMITE_TOP_POSICOES ? `${ord}º lugar` : 'Após 30º';
            return `
            <div class="item-admin">
                <div>
                    <strong>[${rotuloOrdem}] ${prod.nome}</strong>
                    <span>${prod.categoria} — G: ${formatarMoeda(prod.preco_g || prod.preco)}</span>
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
    const { data, error } = await db
        .from('comandas')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300);

    if (error) {
        console.error('Erro ao carregar comandas:', error);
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
    const itensResumo = formatarItensComanda(cmd);

    return `
        <div class="card-comanda">
            <div class="card-comanda-info">
                <strong>#${cmd.id} — ${cmd.cliente_nome || 'Cliente'}</strong>
                <p>Data: ${formatarDataHoraBR(cmd.created_at)} | Modalidade: <b>${cmd.tipo_pedido || 'Retirada'}</b> | Pagamento: ${cmd.forma_pagamento || '-'}</p>
                <p>Status: <b>${cmd.status || 'Novo'}</b> | Itens: ${itensResumo}</p>
                ${isEntrega && taxaEntrega > 0 ? `<p><small>Taxa de Entrega: ${formatarMoeda(taxaEntrega)}</small></p>` : ''}
                ${!isMesa && telefone ? `<small>Tel: ${telefone}</small>` : ''}
                ${!isMesa && cmd.endereco ? `<small> — Endereço: ${cmd.endereco}</small>` : ''}
                ${cmd.observacoes ? `<p><small>Obs: ${cmd.observacoes}</small></p>` : ''}
            </div>
            <div class="comanda-total">
                <strong>${formatarMoeda(cmd.total)}</strong>
                <select onchange="atualizarStatusComanda(${cmd.id}, this.value)">
                    <option value="Novo" ${cmd.status === 'Novo' ? 'selected' : ''}>Novo</option>
                    <option value="Preparando" ${cmd.status === 'Preparando' ? 'selected' : ''}>Preparando</option>
                    <option value="Saiu para entrega" ${cmd.status === 'Saiu para entrega' ? 'selected' : ''}>Saiu para entrega</option>
                    <option value="Concluído" ${cmd.status === 'Concluído' ? 'selected' : ''}>Concluído</option>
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

    if (!todasComandas.length) {
        container.innerHTML = '<p>Nenhum pedido registrado ainda.</p>';
        return;
    }

    container.innerHTML = todasComandas
        .map((cmd) => criarCardComandaHTML(cmd, { mostrarVisualizar: true }))
        .join('');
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
        const rotuloPeriodo = diaFiltro
            ? `Dia ${formatarDiaBR(diaFiltro)}`
            : mesFiltro
                ? `Mês ${mesFiltro}`
                : 'Todo o período';

        resumoEl.innerHTML = `
            <div class="card-resumo">
                <span>Período</span>
                <strong>${rotuloPeriodo}</strong>
            </div>
            <div class="card-resumo">
                <span>Vendas / Pedidos</span>
                <strong>${filtradas.length}</strong>
            </div>
            <div class="card-resumo">
                <span>Total em Vendas</span>
                <strong>${formatarMoeda(totalFaturado)}</strong>
            </div>
        `;
    }

    if (!filtradas.length) {
        container.innerHTML = '<p>Nenhuma venda encontrada para o filtro selecionado.</p>';
        return;
    }

    container.innerHTML = filtradas
        .map((cmd) => criarCardComandaHTML(cmd, { mostrarVisualizar: true }))
        .join('');
}

window.limparFiltrosRelatorio = function () {
    if (document.getElementById('filtro-relatorio-dia')) document.getElementById('filtro-relatorio-dia').value = '';
    if (document.getElementById('filtro-relatorio-mes')) document.getElementById('filtro-relatorio-mes').value = '';
    renderizarRelatorioVendas();
};

function renderizarEntregasAdmin() {
    const container = document.getElementById('lista-entregas-admin');
    if (!container) return;

    const diaFiltro = (document.getElementById('filtro-entrega-dia')?.value || '').trim();
    const busca = normalizarTexto(document.getElementById('filtro-entrega-busca')?.value || '');

    const entregas = todasComandas.filter((cmd) => {
        const tipo = normalizarTexto(cmd.tipo_pedido);
        if (!tipo.includes('ENTREGA')) return false;

        const chaveDia = obterChaveDiaLocal(cmd.created_at);
        if (diaFiltro && chaveDia !== diaFiltro) return false;

        if (busca) {
            const telefone = obterTelefoneComanda(cmd);
            const alvo = normalizarTexto(`${cmd.cliente_nome || ''} ${cmd.endereco || ''} ${telefone}`);
            if (!alvo.includes(busca)) return false;
        }

        return true;
    });

    if (!entregas.length) {
        container.innerHTML = '<p>Nenhuma entrega encontrada para o filtro selecionado.</p>';
        return;
    }

    const gruposPorDia = entregas.reduce((acc, cmd) => {
        const chaveDia = obterChaveDiaLocal(cmd.created_at) || 'sem-data';
        if (!acc[chaveDia]) acc[chaveDia] = [];
        acc[chaveDia].push(cmd);
        return acc;
    }, {});

    container.innerHTML = Object.entries(gruposPorDia)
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
    if (document.getElementById('filtro-entrega-dia')) document.getElementById('filtro-entrega-dia').value = '';
    if (document.getElementById('filtro-entrega-busca')) document.getElementById('filtro-entrega-busca').value = '';
    renderizarEntregasAdmin();
};

window.atualizarStatusComanda = async function (id, novoStatus) {
    const { error } = await db.from('comandas').update({ status: novoStatus }).eq('id', id);
    if (error) {
        console.error('Erro ao atualizar comanda:', error);
        return alert('Erro ao atualizar status: ' + error.message);
    }
    await carregarComandasAdmin();
};

window.excluirComanda = async function (id) {
    if (!confirm(`Deseja realmente excluir a comanda #${id}?`)) return;
    const { error } = await db.from('comandas').delete().eq('id', id);
    if (error) {
        console.error('Erro ao excluir comanda:', error);
        return alert('Erro ao excluir comanda: ' + error.message);
    }
    await carregarComandasAdmin();
};

// ==========================================
// 9. VISUALIZAÇÃO E IMPRESSÃO BLUETOOTH DUPLA (RP80-PLUS)
// ==========================================
function sanitizarTextoTermico(texto) {
    return String(texto || '')
        .replace(/—/g, '-')
        .replace(/–/g, '-')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\x20-\x7E\n\r]/g, ' ');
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
    if (isEntrega && cmd.endereco) {
        linhas.push(...quebrarLinhaCupom(`End: ${cmd.endereco}`, 38));
    }
    linhas.push(`Pagamento: ${cmd.forma_pagamento || '-'}`);
    linhas.push(sepTr);
    linhas.push('ITENS:');

    if (Array.isArray(cmd.itens) && cmd.itens.length) {
        cmd.itens.forEach((item, indice) => {
            if (indice > 0) {
                linhas.push('');
            }
            const linhasItem = montarLinhasItemDetalhado(item);
            linhasItem.forEach((linha) => {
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
    const idBotao = slot === 2 ? 'btn-bluetooth-rp80-2' : 'btn-bluetooth-rp80';
    const btn = document.getElementById(idBotao);
    if (!btn) return;
    btn.classList.toggle('conectado', Boolean(conectado));
    btn.textContent = slot === 2 ? 'ᛒ2' : 'ᛒ';
    const rotulo = slot === 2 ? 'Impressora 2 (Entrega)' : 'Impressora 1 (RP80-PLUS)';
    btn.setAttribute('aria-label', conectado ? `${rotulo} conectada` : `${rotulo} desconectada`);
    btn.setAttribute('title', conectado ? `${rotulo} conectada` : `${rotulo} desconectada`);
}

async function obterCaracteristicaEscrita(server) {
    const services = await server.getPrimaryServices();
    for (const service of services) {
        const chars = await service.getCharacteristics();
        for (const ch of chars) {
            if (ch.properties.write || ch.properties.writeWithoutResponse) {
                return ch;
            }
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
        return alert(
            'Seu navegador não suporta Web Bluetooth direto. Use Chrome ou Edge em HTTPS (Android/Windows) ou use a janela de impressão do cupom.'
        );
    }

    try {
        if (slotObj.device && slotObj.device.gatt.connected && slotObj.characteristic) {
            atualizarBotaoBluetoothUI(alvoSlot, true);
            return alert(`Impressora ${alvoSlot} (${slotObj.nome}) já está conectada.`);
        }

        if (slotObj.device && !slotObj.device.gatt.connected) {
            const server = await slotObj.device.gatt.connect();
            const ch = await obterCaracteristicaEscrita(server);
            if (ch) {
                slotObj.characteristic = ch;
                salvarSessaoBluetooth(alvoSlot, slotObj.nome);
                atualizarBotaoBluetoothUI(alvoSlot, true);
                return alert(`Impressora ${alvoSlot} (${slotObj.nome}) reconectada!`);
            }
        }

        const device = await navigator.bluetooth.requestDevice({
            acceptAllDevices: true,
            optionalServices: [
                '000018f0-0000-1000-8000-00805f9b34fb',
                'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
                '49535343-fe7d-4ae5-8fa9-9fafd205e455'
            ]
        });

        const server = await device.gatt.connect();
        const characteristicEncontrada = await obterCaracteristicaEscrita(server);

        if (!characteristicEncontrada) {
            return alert('Dispositivo conectado via Bluetooth, mas nenhuma característica de escrita ESC/POS foi exposta.');
        }

        slotObj.device = device;
        slotObj.characteristic = characteristicEncontrada;
        slotObj.nome = device.name || (alvoSlot === 1 ? 'RP80-PLUS' : 'RP80-PLUS #2');

        device.addEventListener('gattserverdisconnected', () => {
            slotObj.characteristic = null;
            atualizarBotaoBluetoothUI(alvoSlot, false);
        });

        salvarSessaoBluetooth(alvoSlot, slotObj.nome);
        atualizarBotaoBluetoothUI(alvoSlot, true);
        alert(`Impressora ${alvoSlot} (${slotObj.nome}) conectada!`);
    } catch (err) {
        console.error(`Erro Bluetooth slot ${alvoSlot}:`, err);
        if (err.name !== 'NotFoundError') {
            limparSessaoBluetooth(alvoSlot);
            alert(`Não foi possível conectar a impressora ${alvoSlot}: ` + err.message);
        }
    }
};

async function enviarTextoParaSlotBluetooth(slot, textoCupom) {
    const slotObj = impressorasBT[slot];
    if (!slotObj || !slotObj.characteristic || !slotObj.device?.gatt?.connected) {
        throw new Error(`Impressora ${slot} não conectada`);
    }

    const payload = codificarBytesESCPS(textoCupom);
    const tamanhoBloco = 96;

    for (let i = 0; i < payload.length; i += tamanhoBloco) {
        const fatia = payload.slice(i, i + tamanhoBloco);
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
    if (!janela) {
        return alert('Permita pop-ups no navegador para abrir o cupom de impressão.');
    }

    const textoSeguro = sanitizarTextoTermico(textoCupom)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    janela.document.write(`
        <!DOCTYPE html>
        <html lang="pt-BR">
        <head>
            <meta charset="UTF-8">
            <title>Cupom RP80-PLUS - Luccas Pizzas</title>
            <style>
                @page { size: 80mm auto; margin: 2mm; }
                body {
                    font-family: 'Courier New', monospace;
                    font-size: 20px;
                    font-weight: 900;
                    line-height: 1.35;
                    margin: 0;
                    padding: 2px;
                    color: #000000;
                    -webkit-font-smoothing: none;
                }
                pre {
                    white-space: pre-wrap;
                    word-break: break-word;
                    margin: 0;
                    font-size: 20px;
                    font-weight: 900;
                    color: #000000;
                }
            </style>
        </head>
        <body>
            <pre>${textoSeguro}</pre>
            <script>
                window.onload = function () {
                    window.print();
                };
            <\/script>
        </body>
        </html>
    `);
    janela.document.close();
}

async function imprimirComandaPorModalidade(cmd, opcoes = {}) {
    const { silenciosoSemImpressora = false } = opcoes;
    const textoCupom = montarTextoCupomRP80(cmd);
    const isEntrega = normalizarTexto(cmd.tipo_pedido).includes('ENTREGA');

    const slot1Conectado = Boolean(impressorasBT[1].characteristic && impressorasBT[1].device?.gatt?.connected);
    const slot2Conectado = Boolean(impressorasBT[2].characteristic && impressorasBT[2].device?.gatt?.connected);

    if (slot1Conectado) {
        try {
            await enviarTextoParaSlotBluetooth(1, textoCupom);

            if (isEntrega && slot2Conectado) {
                await enviarTextoParaSlotBluetooth(2, textoCupom);
                alert(`Comanda #${cmd.id} impressa na RP80-PLUS (1) e na impressora 2 (Entrega)!`);
            } else {
                alert(`Comanda #${cmd.id} enviada para a RP80-PLUS!`);
            }
            return;
        } catch (err) {
            console.error('Falha na impressão Bluetooth principal:', err);
            alert('Falha na RP80-PLUS (' + err.message + '). Abrindo janela de impressão...');
        }
    }

    if (!silenciosoSemImpressora) {
        enviarCupomViaJanelaImpressao(textoCupom);
    }
}

window.visualizarComanda = function (id) {
    const cmd = todasComandas.find((c) => Number(c.id) === Number(id));
    if (!cmd) return;

    const modal = document.getElementById('modal-comanda');
    const titulo = document.getElementById('modal-comanda-titulo');
    const preview = document.getElementById('cupom-preview');
    const btnImprimir = document.getElementById('btn-imprimir-modal-comanda');

    if (titulo) titulo.textContent = `Comanda #${cmd.id} — ${cmd.cliente_nome || ''}`;
    if (preview) preview.textContent = montarTextoCupomRP80(cmd);
    if (btnImprimir) {
        btnImprimir.onclick = () => imprimirComandaRP80(cmd.id);
    }

    if (modal) {
        modal.classList.add('ativo');
        modal.style.display = 'flex';
    }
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
