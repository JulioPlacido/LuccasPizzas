// ==========================================
// 1. CONFIGURAÇÃO SUPABASE (LUCCAS PIZZAS)
// ==========================================
Const SUPABASE_URL = ‘https://ofxbuxjljweetdmyznk.supabase.co’;
Const SUPABASE_KEY = ‘eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9meGJ1eGpsandlZXRkbXl6bmsiLCJyb2xlIjoiYW5vbiIsImlhdCI6MTc2NTQyMTM5NSwiZXhwIjoyMDgxMDk3Mzk1fQ.PLACEHOLDER_SUBSTITUA_PELA_SUA_CHAVE_ANON_COMPLETA’;

Const LIMITE_TOP_POSICOES = 30;
Const STORAGE_BT_KEY = ‘luccas_pizzas_bt_sessao_v1’;
Const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

Let todosProdutos = [];
Let todasComandas = [];
Let categoriaAtual = ‘PIZZAS SALGADAS’;
Let carrinho = [];
Let modalidadePedido = ‘Retirada’;
Let produtoSelecionadoModal = null;
Let modoModalAtual = ‘ÚNICO’;
Let tamanhoSelecionadoModal = ‘G’;
Let bordaSelecionadaModal = ‘’;

Const impressorasBT = {
    1: { device: null, characteristic: null, nome: ‘RP80-PLUS’ },
    2: { device: null, characteristic: null, nome: ‘RP80-PLUS #2’ }
};

// ==========================================
// 2. INICIALIZAÇÃO AUTOMÁTICA
// ==========================================
Document.addEventListener(‘DOMContentLoaded’, async () => {
    atualizarBotaoBluetoothUI(1, false);
    atualizarBotaoBluetoothUI(2, false);
    await tentarReconectarBluetoothEmSegundoPlano();

    await carregarProdutos();

    if (document.getElementById(‘grid-produtos’)) {
        configurarAbas();
        alterarModalidade(‘Retirada’);
        renderizarCatalogo();
        renderizarCarrinho();
    }

    If (document.getElementById(‘form-produto’)) {
        configurarFormularioAdmin();
        renderizarTop30Admin();
        renderizarListaAdmin();
        await carregarComandasAdmin();
    }
});

// ==========================================
// 3. DADOS, ORDENAÇÃO (1º–30º), BORDAS E CÁLCULOS
// ==========================================
Function obterOrdemProduto(prod) {
    Const val = Number(prod?.ordem);
    If (Number.isFinite(val) && val >= 1 && val <= LIMITE_TOP_POSICOES) return val;
    If (Number.isFinite(val) && val > LIMITE_TOP_POSICOES && val < 999) return val;
    Return 999;
}

Function ordenarProdutosParaGrade(lista) {
    Return [...lista].sort((a, b) => {
        Const ordemA = obterOrdemProduto(a);
        Const ordemB = obterOrdemProduto(b);
        If (ordemA !== ordemB) return ordemA – ordemB;
        Return String(a.nome || ‘’).localeCompare(String(b.nome || ‘’), ‘pt-BR’);
    });
}

Async function carregarProdutos() {
    Const { data, error } = await db
        .from(‘produtos’)
        .select(‘*’);

    If (error) {
        Console.error(‘Erro ao carregar produtos:’, error);
        todosProdutos = [];
        return;
    }

    todosProdutos = ordenarProdutosParaGrade(data || []);
}

Function ehPizzaDoce(categoria) {
    Return normalizarTexto(categoria).includes(‘DOCE’);
}

Function ehPizzaSalgada(categoria) {
    Return normalizarTexto(categoria).includes(‘SALGADA’);
}

Function ehPizza(categoria) {
    Return ehPizzaDoce(categoria) || ehPizzaSalgada(categoria);
}

Function ehCategoriaSemTamanho(categoria) {
    Const c = normalizarTexto(categoria);
    Return c.includes(‘BEBIDA’) || c.includes(‘YAKISOBA’);
}

Function obterOpcoesBordasPorCategoria(categoria) {
    If (ehPizzaDoce(categoria)) {
        Return [‘Chocolate’, ‘Goiabada’];
    }
    If (ehPizzaSalgada(categoria)) {
        Return [‘Catupiry’, ‘Cheddar’];
    }
    Return [];
}

Function obterPrecoBorda(categoria, bordaNome, tamanho = ‘G’) {
    If (!bordaNome) return 0;
    Const tam = tamanho === ‘M’ ? ‘M’ : ‘G’;
    Const opcoesValidas = obterOpcoesBordasPorCategoria(categoria);
    If (!opcoesValidas.includes(bordaNome)) return 0;

    If (ehPizzaDoce(categoria)) {
        Return tam === ‘G’ ? 8 : 4;
    }
    If (ehPizzaSalgada(categoria)) {
        Return tam === ‘G’ ? 6 : 4;
    }
    Return 0;
}

Function obterPrecoPorTamanho(prod, tamanho = ‘G’) {
    Const m = Number(prod.preco_m || 0);
    Const g = Number(prod.preco_g || 0);
    Const base = Number(prod.preco || 0);

    If (ehCategoriaSemTamanho(prod.categoria)) {
        Return base || g || m || 0;
    }

    If (tamanho === ‘G’ && g > 0) return g;
    If (tamanho === ‘M’ && m > 0) return m;
    If (g > 0) return g;
    If (m > 0) return m;
    Return base;
}

Function calcularMetadeTruncada(valor) {
    Const num = Number(valor || 0);
    Return Math.trunc(num * 50) / 100;
}

Function calcularPrecoDoisSabores(saboresSelecionados, tamanho = ‘G’) {
    If (!saboresSelecionados || saboresSelecionados.length === 0) return 0;

    If (saboresSelecionados.length === 1) {
        Const valorInteiro = obterPrecoPorTamanho(saboresSelecionados[0], tamanho);
        Return calcularMetadeTruncada(valorInteiro);
    }

    Const somaMetades = saboresSelecionados.reduce((soma, sabor) => {
        Const valorSaborNoTamanho = obterPrecoPorTamanho(sabor, tamanho);
        Return soma + calcularMetadeTruncada(valorSaborNoTamanho);
    }, 0);

    Return Number(somaMetades.toFixed(2));
}

Function formatarMoeda(valor) {
    Return Number(valor || 0).toLocaleString(‘pt-BR’, {
        Style: ‘currency’,
        Currency: ‘BRL’
    });
}

Function normalizarTexto(txt) {
    Return String(txt || ‘’)
        .normalize(‘NFD’)
        .replace(/[\u0300-\u036f]/g, ‘’)
        .trim()
        .toUpperCase();
}

Function categoriaCombate(catProduto, catAba) {
    Const p = normalizarTexto(catProduto);
    Const a = normalizarTexto(catAba);

    If (!a || a === ‘TODOS’ || a === ‘TODAS’) return true;
    If (p === a) return true;
    If (a.includes(‘DOCE’) && p.includes(‘DOCE’)) return true;
    If (a.includes(‘SALGADA’) && p.includes(‘SALGADA’)) return true;
    If (a.includes(‘YAKISOBA’) && p.includes(‘YAKISOBA’)) return true;
    If (a.includes(‘BEBIDA’) && p.includes(‘BEBIDA’)) return true;

    Return p.includes(a) || a.includes(p);
}

Function obterChaveDiaLocal(isoOrDate) {
    Const d = isoOrDate ? new Date(isoOrDate) : new Date();
    If (Number.isNaN(d.getTime())) return ‘’;
    Const ano = d.getFullYear();
    Const mês = String(d.getMonth() + 1).padStart(2, ‘0’);
    Const dia = String(d.getDate()).padStart(2, ‘0’);
    Return `${ano}-${mês}-${dia}`;
}

Function obterChaveMesLocal(isoOrDate) {
    Const chaveDia = obterChaveDiaLocal(isoOrDate);
    Return chaveDia ? chaveDia.slice(0, 7) : ‘’;
}

Function formatarDataHoraBR(isoOrDate) {
    Const d = isoOrDate ? new Date(isoOrDate) : new Date();
    If (Number.isNaN(d.getTime())) return ‘-‘;
    Return d.toLocaleString(‘pt-BR’);
}

Function formatarDiaBR(chaveDia) {
    If (!chaveDia) return ‘-‘;
    Const partes = chaveDia.split(‘-‘);
    If (partes.length !== 3) return chaveDia;
    Return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

// ==========================================
// 4. VITRINE / CATÁLOGO (INDEX.HTML)
// ==========================================
Function configurarAbas() {
    Const botoesAbas = document.querySelectorAll(
        ‘.aba-categoria, .tab-categoria, .btn-categoria, [data-categoria], nav button, .categorias button’
    );
    If (!botoesAbas.length) return;

    botoesAbas.forEach((btn) => {
        btn.addEventListener(‘click’, (e) => {
            e.preventDefault();
            botoesAbas.forEach((b) => {
                b.classList.remove(‘ativa’, ‘active’, ‘selecionada’);
            });
            Btn.classList.add(‘ativa’);

            Const valorAba = btn.dataset.categoria || btn.dataset.cat || btn.textContent.trim();
            categoriaAtual = valorAba;
            renderizarCatalogo();
        });
    });
}

Function renderizarCatalogo() {
    Const grid = document.getElementById(‘grid-produtos’);
    If (!grid) return;

    Const filtrados = ordenarProdutosParaGrade(
        todosProdutos.filter((p) => {
            const disponivel = p.disponivel !== false;
            return disponivel && categoriaCombate(p.categoria, categoriaAtual);
        })
    );

    If (!filtrados.length) {
        Grid.innerHTML = `<p class=”vazio-aviso”>Nenhum produto cadastrado em “${categoriaAtual}”.</p>`;
        Return;
    }

    Grid.innerHTML = filtrados
        .map((prod) => {
            Const precoM = Number(prod.preco_m || 0);
            Const precoG = Number(prod.preco_g || 0);
            Const precoUnico = Number(prod.preco || 0);
            Const semTamanho = ehCategoriaSemTamanho(prod.categoria);

            Let precoTexto = formatarMoeda(precoUnico || precoG || precoM);
            If (!semTamanho) {
                If (precoG > 0 && precoM > 0) {
                    precoTexto = `G: ${formatarMoeda(precoG)} | M: ${formatarMoeda(precoM)}`;
                } else if (precoG > 0) {
                    precoTexto = `G: ${formatarMoeda(precoG)}`;
                } else if (precoM > 0) {
                    precoTexto = `M: ${formatarMoeda(precoM)}`;
                }
            }

            Const fotoHtml = prod.imagem_url
                ? `<img src=”${prod.imagem_url}” alt=”${prod.nome}” class=”produto-img” loading=”lazy”>`
                : `<div class=”produto-img sem-foto”>Sem foto</div>`;

            Const temTamanhoG = !semTamanho && precoG > 0;
            Const botaoDoisSaboresHtml = temTamanhoG
                ? `<button type=”button” class=”btn-dois-sabores” onclick=”abrirModalDoisSabores(${prod.id})”>2 SABORES</button>`
                : ‘’;

            Return `
                <div class=”card-produto”>
                    ${fotoHtml}
                    <div class=”card-corpo”>
                        <h3>${prod.nome}</h3>
                        <p class=”descricao”>${prod.descricao || ‘’}</p>
                        <div class=”card-rodape”>
                            <span class=”preco”>${precoTexto}</span>
                            <div class=”acoes-card-botoes”>
                                <button type=”button” class=”btn-escolher” onclick=”abrirModalEscolhaSimples(${prod.id})”>
                                    ESCOLHER
                                </button>
                                ${botaoDoisSaboresHtml}
                            </div>
                        </div>
                    </div>
                </div>
            `;
        })
        .join(‘’);
}

// ==========================================
// 5. MODAIS: ESCOLHER (G, M + BORDAS) E 2 SABORES (SALGADA/DOCE + BORDAS)
// ==========================================
Function definirTamanhoPadrao(prod) {
    If (ehCategoriaSemTamanho(prod.categoria)) return ‘’;
    If (Number(prod.preco_g || 0) > 0) return ‘G’;
    If (Number(prod.preco_m || 0) > 0) return ‘M’;
    Return ‘G’;
}

Function obterCategoriaAtivaParaBordas(saboresEscolhidos = []) {
    If (modoModalAtual === ‘DOIS_SABORES’ && saboresEscolhidos.length) {
        Const temDoce = saboresEscolhidos.some((s) => ehPizzaDoce(s.categoria));
        Const temSalgada = saboresEscolhidos.some((s) => ehPizzaSalgada(s.categoria));
        If (temDoce && !temSalgada) return ‘PIZZAS DOCES’;
        If (temSalgada && !temDoce) return ‘PIZZAS SALGADAS’;
        If (produtoSelecionadoModal && ehPizza(produtoSelecionadoModal.categoria)) {
            Return produtoSelecionadoModal.categoria;
        }
        Return ‘PIZZAS SALGADAS’;
    }
    Return produtoSelecionadoModal?.categoria || ‘’;
}

Function renderizarSeletorBordas(categoriaRef) {
    Const bloco = document.getElementById(‘bloco-bordas’);
    Const lista = document.getElementById(‘lista-bordas’);
    If (!bloco || !lista) return;

    Const opcoes = obterOpcoesBordasPorCategoria(categoriaRef);
    If (!opcoes.length) {
        bordaSelecionadaModal = ‘’;
        bloco.style.display = ‘none’;
        lista.innerHTML = ‘’;
        return;
    }

    If (bordaSelecionadaModal && !opcoes.includes(bordaSelecionadaModal)) {
        bordaSelecionadaModal = ‘’;
    }

    Bloco.style.display = ‘block’;
    Const tam = tamanhoSelecionadoModal === ‘M’ ? ‘M’ : ‘G’;

    Const botoes = [
        `
        <button
            Type=”button”
            Class=”btn-borda ${bordaSelecionadaModal === ‘’ ? ‘ativo’ : ‘’}”
            Onclick=”selecionarBordaModal(‘’)”
        >
            Sem borda (R$ 0,00)
        </button>
        `
    ].concat(
        Opcoes.map((nomeBorda) => {
            Const precoBorda = obterPrecoBorda(categoriaRef, nomeBorda, tam);
            Return `
                <button
                    Type=”button”
                    Class=”btn-borda ${bordaSelecionadaModal === nomeBorda ? ‘ativo’ : ‘’}”
                    Onclick=”selecionarBordaModal(‘${nomeBorda}’)”
                >
                    ${nomeBorda} (${tam}) — ${formatarMoeda(precoBorda)}
                </button>
            `;
        })
    );

    Lista.innerHTML = botoes.join(‘’);
}

Function renderizarSeletorTamanhos(prod) {
    Const containerTam = document.getElementById(‘modal-tamanhos’);
    If (!containerTam) return;

    Const semTamanho = ehCategoriaSemTamanho(prod.categoria);
    Const precoM = Number(prod.preco_m || 0);
    Const precoG = Number(prod.preco_g || 0);
    Const precoBase = Number(prod.preco || 0);

    If (semTamanho) {
        tamanhoSelecionadoModal = ‘’;
        const valorItem = precoBase || precoG || precoM || 0;
        containerTam.innerHTML = `
            <button type=”button” class=”btn-tamanho ativo”>
                Valor — ${formatarMoeda(valorItem)}
            </button>
        `;
        Return;
    }

    If (modoModalAtual === ‘DOIS_SABORES’) {
        tamanhoSelecionadoModal = ‘G’;
        const valorG = precoG > 0 ? precoG : precoBase;
        containerTam.innerHTML = `
            <button
                Type=”button”
                Class=”btn-tamanho ativo”
                Onclick=”selecionarTamanhoModal(‘G’)”
            >
                Tamanho G — ½: ${formatarMoeda(calcularMetadeTruncada(valorG))}
            </button>
        `;
        Return;
    }

    Const opcoes = [];
    If (precoG > 0) {
        Opcoes.push({ tam: ‘G’, rotulo: `Tamanho G — ${formatarMoeda(precoG)}` });
    }
    If (precoM > 0) {
        Opcoes.push({ tam: ‘M’, rotulo: `Tamanho M — ${formatarMoeda(precoM)}` });
    }
    If (!opcoes.length) {
        Opcoes.push({ tam: ‘G’, rotulo: `Padrão — ${formatarMoeda(precoBase)}` });
    }

    containerTam.innerHTML = opcoes
        .map(
            (op) => `
            <button
                Type=”button”
                Class=”btn-tamanho ${tamanhoSelecionadoModal === op.tam ? ‘ativo’ : ‘’}”
                Onclick=”selecionarTamanhoModal(‘${op.tam}’)”
            >
                ${op.rotulo}
            </button>
        `
        )
        .join(‘’);
}

Window.abrirModalEscolhaSimples = function (produtoId) {
    Const prod = todosProdutos.find((p) => Number(p.id) === Number(produtoId));
    If (!prod) return;

    produtoSelecionadoModal = prod;
    modoModalAtual = ‘ÚNICO’;
    tamanhoSelecionadoModal = definirTamanhoPadrao(prod);
    bordaSelecionadaModal = ‘’;

    const modal = document.getElementById(‘modal-produto’);
    const titulo = document.getElementById(‘modal-titulo’);
    const desc = document.getElementById(‘modal-descricao’);
    const blocoSabores = document.getElementById(‘bloco-sabores’);

    if (titulo) {
        titulo.textContent = ehCategoriaSemTamanho(prod.categoria)
            ? `${prod.nome} — Selecionar`
            : `${prod.nome} — Tamanho e Valor`;
    }
    If (desc) {
        Desc.textContent = prod.descricao || (
            ehCategoriaSemTamanho(prod.categoria)
                ? ‘Confirme para adicionar à comanda.’
                : ‘Escolha o tamanho e, se quiser, a borda recheada.’
        );
    }
    If (blocoSabores) blocoSabores.style.display = ‘none’;

    renderizarSeletorTamanhos(prod);
    renderizarSeletorBordas(prod.categoria);
    atualizarResumoModal();

    if (modal) {
        modal.classList.add(‘ativo’);
        modal.style.display = ‘flex’;
    } else {
        Const valor = obterPrecoPorTamanho(prod, tamanhoSelecionadoModal);
        adicionarItemNaComanda({
            tipo_item: ‘ÚNICO’,
            categoria: prod.categoria,
            produto_id: prod.id,
            produto_nome: prod.nome,
            nome: prod.nome,
            tamanho: tamanhoSelecionadoModal || null,
            sabores: [prod.nome],
            quantidade: 1,
            preco_unitario: valor,
            subtotal: valor
        });
    }
};

Window.abrirModalDoisSabores = function (produtoId) {
    Const prod = todosProdutos.find((p) => Number(p.id) === Number(produtoId));
    If (!prod) return;

    If (ehCategoriaSemTamanho(prod.categoria) || Number(prod.preco_g || 0) <= 0) {
        Return alert(‘A opção de 2 sabores está disponível apenas para pizzas no tamanho G.’);
    }

    produtoSelecionadoModal = prod;
    modoModalAtual = ‘DOIS_SABORES’;
    tamanhoSelecionadoModal = ‘G’;
    bordaSelecionadaModal = ‘’;

    const modal = document.getElementById(‘modal-produto’);
    const titulo = document.getElementById(‘modal-titulo’);
    const desc = document.getElementById(‘modal-descricao’);
    const blocoSabores = document.getElementById(‘bloco-sabores’);
    const instrucao = document.getElementById(‘instrucao-sabores’);
    const listaSabores = document.getElementById(‘lista-sabores’);

    if (titulo) titulo.textContent = `2 Sabores (Tamanho G) — A partir de ${prod.nome}`;
    if (desc) desc.textContent = ‘Disponível apenas no tamanho G. Misture salgada e doce se quiser: soma a metade de cada sabor + borda opcional.’;
    if (blocoSabores) blocoSabores.style.display = ‘block’;
    if (instrucao) instrucao.textContent = ‘Marque até 2 sabores (salgadas e/ou doces, cada metade vale 50% no tamanho G):’;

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
                Const checked = Number(item.id) === Number(prod.id) ? ‘checked’ : ‘’;
                Const metadeItem = formatarMoeda(calcularMetadeTruncada(item.preco_g));
                Const tipoTag = ehPizzaDoce(item.categoria) ? ‘Doce’ : ‘Salgada’;
                Return `
                    <label class=”sabor-item”>
                        <input
                            Type=”checkbox”
                            Class=”check-sabor”
                            Value=”${item.id}”
                            ${checked}
                            Onchange=”validarLimiteDoisSabores(); atualizarResumoModal()”
                        >
                        <span>${item.nome} [${tipoTag}] (1/2 G: ${metadeItem})</span>
                    </label>
                `;
            })
            .join(‘’);
    }

    renderizarSeletorBordas(prod.categoria);
    atualizarResumoModal();

    if (modal) {
        modal.classList.add(‘ativo’);
        modal.style.display = ‘flex’;
    }
};

Window.fecharModalProduto = function () {
    Const modal = document.getElementById(‘modal-produto’);
    If (!modal) return;
    Modal.classList.remove(‘ativo’);
    Modal.style.display = ‘none’;
    produtoSelecionadoModal = null;
    bordaSelecionadaModal = ‘’;
};

Window.selecionarTamanhoModal = function (tam) {
    If (produtoSelecionadoModal && ehCategoriaSemTamanho(produtoSelecionadoModal.categoria)) {
        tamanhoSelecionadoModal = ‘’;
    } else {
        tamanhoSelecionadoModal = modoModalAtual === ‘DOIS_SABORES’ ? ‘G’ : tam;
    }
    If (produtoSelecionadoModal) {
        renderizarSeletorTamanhos(produtoSelecionadoModal);
        renderizarSeletorBordas(obterCategoriaAtivaParaBordas(obterSaboresSelecionadosModal()));
    }
    atualizarResumoModal();
};

Window.selecionarBordaModal = function (nomeBorda) {
    bordaSelecionadaModal = nomeBorda || ‘’;
    if (produtoSelecionadoModal) {
        renderizarSeletorBordas(obterCategoriaAtivaParaBordas(obterSaboresSelecionadosModal()));
    }
    atualizarResumoModal();
};

Function obterSaboresSelecionadosModal() {
    Const checks = Array.from(document.querySelectorAll(‘.check-sabor:checked’));
    Return checks
        .map(© => todosProdutos.find((p) => Number(p.id) === Number(c.value)))
        .filter(Boolean);
}

Window.validarLimiteDoisSabores = function () {
    Const checks = Array.from(document.querySelectorAll(‘.check-sabor:checked’));
    If (checks.length > 2) {
        Checks[checks.length – 1].checked = false;
        Alert(‘Você pode selecionar no máximo 2 sabores.’);
    }
};

Window.atualizarResumoModal = function () {
    If (!produtoSelecionadoModal) return;
    Const elTotal = document.getElementById(‘modal-preco-total’);
    If (!elTotal) return;

    If (modoModalAtual === ‘ÚNICO’) {
        Const precoBase = obterPrecoPorTamanho(produtoSelecionadoModal, tamanhoSelecionadoModal);
        Const precoBorda = obterPrecoBorda(produtoSelecionadoModal.categoria, bordaSelecionadaModal, tamanhoSelecionadoModal);
        elTotal.textContent = formatarMoeda(Number((precoBase + precoBorda).toFixed(2)));
        return;
    }

    Const saboresEscolhidos = obterSaboresSelecionadosModal();
    Const listaFinal = saboresEscolhidos.length ? saboresEscolhidos : [produtoSelecionadoModal];
    Const catBordas = obterCategoriaAtivaParaBordas(listaFinal);
    renderizarSeletorBordas(catBordas);

    const totalMetades = calcularPrecoDoisSabores(listaFinal, ‘G’);
    const precoBorda = obterPrecoBorda(catBordas, bordaSelecionadaModal, ‘G’);
    elTotal.textContent = formatarMoeda(Number((totalMetades + precoBorda).toFixed(2)));
};

Window.confirmarModalProduto = function () {
    If (!produtoSelecionadoModal) return;

    Const semTamanho = ehCategoriaSemTamanho(produtoSelecionadoModal.categoria);

    If (modoModalAtual === ‘ÚNICO’) {
        Const precoBase = obterPrecoPorTamanho(produtoSelecionadoModal, tamanhoSelecionadoModal);
        Const precoBorda = obterPrecoBorda(produtoSelecionadoModal.categoria, bordaSelecionadaModal, tamanhoSelecionadoModal);
        Const precoUnitario = Number((precoBase + precoBorda).toFixed(2));
        Const tamSalvo = semTamanho ? null : (tamanhoSelecionadoModal || ‘G’);
        Const sufixoBorda = bordaSelecionadaModal ? ` + Borda ${bordaSelecionadaModal}` : ‘’;

        adicionarItemNaComanda({
            tipo_item: ‘ÚNICO’,
            categoria: produtoSelecionadoModal.categoria,
            produto_id: produtoSelecionadoModal.id,
            produto_nome: produtoSelecionadoModal.nome,
            nome: semTamanho
                ? produtoSelecionadoModal.nome
                : `${produtoSelecionadoModal.nome} – (${tamSalvo})${sufixoBorda}`,
            Tamanho: tamSalvo,
            Borda: bordaSelecionadaModal || null,
            Borda_valor: precoBorda,
            Sabores: [produtoSelecionadoModal.nome],
            Quantidade: 1,
            Preco_unitario: precoUnitario,
            Subtotal: precoUnitario
        });
        fecharModalProduto();
        return;
    }

    Const saboresEscolhidos = obterSaboresSelecionadosModal();
    If (!saboresEscolhidos.length) {
        Return alert(‘Selecione pelo menos 1 sabor.’);
    }

    Const catBordas = obterCategoriaAtivaParaBordas(saboresEscolhidos);
    Const precoSomado = calcularPrecoDoisSabores(saboresEscolhidos, ‘G’);
    Const precoBorda = obterPrecoBorda(catBordas, bordaSelecionadaModal, ‘G’);
    Const precoUnitario = Number((precoSomado + precoBorda).toFixed(2));
    Const nomesSabores = saboresEscolhidos.map((s) => s.nome);

    adicionarItemNaComanda({
        tipo_item: ‘DOIS_SABORES’,
        categoria: catBordas,
        produto_id: produtoSelecionadoModal.id,
        produto_nome: nomesSabores.join(‘ / ‘),
        nome: `${nomesSabores.join(‘ / ‘)} (G)`,
        tamanho: ‘G’,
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
// 6. FORMATAÇÃO DE ITENS (EMPILHADO + SEM TAMANHO EM BEBIDAS/YAKISOBA)
// ==========================================
Function obterCategoriaItem(item) {
    If (item?.categoria) return item.categoria;
    Const prod = item?.produto_id
        ? todosProdutos.find((p) => Number(p.id) === Number(item.produto_id))
        : null;
    Return prod?.categoria || ‘’;
}

Function ehItemDoisSabores(item) {
    If (!item || typeof item !== ‘object’) return false;
    If (item.tipo_item === ‘DOIS_SABORES’) return true;
    If (Array.isArray(item.sabores) && item.sabores.length >= 2) return true;
    Return false;
}

Function obterSaboresItem(item) {
    If (Array.isArray(item?.sabores) && item.sabores.length) {
        Return item.sabores.map((s) => String(s).trim()).filter(Boolean);
    }
    Const bruto = String(item?.produto_nome || item?.nome || ‘’);
    If (bruto.includes(‘/’)) {
        Return bruto
            .replace(/\s*\([GM]\)\s*/gi, ‘’)
            .split(‘/’)
            .map((s) => s.trim())
            .filter(Boolean);
    }
    Return bruto ? [bruto] : [];
}

Function obterNomeItemCupom(item) {
    If (!item || typeof item !== ‘object’) return ‘Item’;

    Const produtoCatalogo = item.produto_id
        ? todosProdutos.find((p) => Number(p.id) === Number(item.produto_id))
        : null;

    Const categoria = obterCategoriaItem(item);
    Const semTamanho = ehCategoriaSemTamanho(categoria);

    Let nomeBase = String(item.nome || item.produto_nome || ‘’).trim();
    Const nomeCatalogo = String(produtoCatalogo?.nome || ‘’).trim();

    If (/^(2L|1L|1,5L|600ML|350ML|LATA)$/i.test(nomeBase) && nomeCatalogo) {
        nomeBase = nomeCatalogo;
    } else if (!nomeBase && nomeCatalogo) {
        nomeBase = nomeCatalogo;
    } else if (nomeCatalogo && nomeBase && !normalizarTexto(nomeBase).includes(normalizarTexto(nomeCatalogo)) && nomeBase.length <= 6) {
        nomeBase = `${nomeCatalogo} ${nomeBase}`;
    }

    If (semTamanho) {
        nomeBase = nomeBase
            .replace(/\s*-\s*\([GM]\)/gi, ‘’)
            .replace(/\s*\([GM]\)/gi, ‘’)
            .trim();
    }

    Return nomeBase || ‘Item’;
}

Function montarLinhasItemDetalhado(item) {
    Const qtd = item.quantidade || 1;
    Const subtotal = formatarMoeda(item.subtotal || item.preco_unitario || 0);
    Const borda = item.borda ? String(item.borda).trim() : ‘’;
    Const categoria = obterCategoriaItem(item);
    Const semTamanho = ehCategoriaSemTamanho(categoria);

    If (ehItemDoisSabores(item)) {
        Const tam = item.tamanho || ‘G’;
        Const sabores = obterSaboresItem(item);
        Const linhas = [`${qtd}x – (${tam})`];

        If (sabores.length === 1) {
            Linhas.push(`1/2 ${sabores[0]}`);
        } else {
            Sabores.slice(0, 2).forEach((sabor) => {
                Linhas.push(`1/2 ${sabor}`);
            });
        }

        If (borda) {
            Linhas.push(`Borda: ${borda}`);
        }
        Linhas.push(`Subtotal: ${subtotal}`);
        Return linhas;
    }

    Const nomeCompleto = obterNomeItemCupom(item);

    If (semTamanho) {
        Const linhas = [`${qtd}x ${nomeCompleto}`];
        If (borda) {
            Linhas.push(`Borda: ${borda}`);
        }
        Linhas.push(`Subtotal: ${subtotal}`);
        Return linhas;
    }

    Const matchTam = nomeCompleto.match(/\(([GM])\)/i);
    Const tam = item.tamanho || (matchTam ? matchTam[1].toUpperCase() : ‘G’);
    Const saborLimpo = nomeCompleto
        .replace(/\s*\+\s*Borda\s+.*/i, ‘’)
        .replace(/\s*-\s*\([GM]\)/gi, ‘’)
        .replace(/\s*\([GM]\)/gi, ‘’)
        .trim();

    Const linhas = [
        `${qtd}x – (${tam})`,
        saborLimpo || nomeCompleto
    ];

    If (borda) {
        Linhas.push(`Borda: ${borda}`);
    }

    Linhas.push(`Subtotal: ${subtotal}`);
    Return linhas;
}

Function formatarItensComanda(cmd) {
    If (!Array.isArray(cmd.itens) || !cmd.itens.length) return ‘Sem itens’;
    Return cmd.itens
        .map((item) => montarLinhasItemDetalhado(item).join(‘ | ‘))
        .join(‘  ///  ‘);
}

// ==========================================
// 7. CARRINHO / COMANDA ATUAL (RETIRADA, ENTREGA + TAXA, MESA)
// ==========================================
Function adicionarItemNaComanda(novoItem) {
    Const chaveNova = JSON.stringify({
        Tipo: novoItem.tipo_item || ‘ÚNICO’,
        Tam: novoItem.tamanho || ‘’,
        Sabores: obterSaboresItem(novoItem).map(normalizarTexto),
        Borda: normalizarTexto(novoItem.borda || ‘’),
        Nome: normalizarTexto(novoItem.nome || ‘’)
    });

    Const existente = carrinho.find((item) => {
        Const chaveItem = JSON.stringify({
            Tipo: item.tipo_item || ‘ÚNICO’,
            Tam: item.tamanho || ‘’,
            Sabores: obterSaboresItem(item).map(normalizarTexto),
            Borda: normalizarTexto(item.borda || ‘’),
            Nome: normalizarTexto(item.nome || ‘’)
        });
        Return chaveItem === chaveNova && Number(item.preco_unitario) === Number(novoItem.preco_unitario);
    });

    If (existente) {
        Existente.quantidade += 1;
        Existente.subtotal = Number((existente.quantidade * existente.preco_unitario).toFixed(2));
    } else {
        Carrinho.push(novoItem);
    }

    renderizarCarrinho();

    const comandaEl = document.getElementById(‘comanda-atual’) || document.getElementById(‘itens-carrinho’);
    if (comandaEl && window.innerWidth < 900) {
        comandaEl.scrollIntoView({ behavior: ‘smooth’, block: ‘nearest’ });
    }
}

Function obterTaxaEntregaDigitada() {
    If (modalidadePedido !== ‘Entrega’) return 0;
    Const raw = parseFloat(document.getElementById(‘taxa-entrega’)?.value);
    If (!Number.isFinite(raw) || raw < 0) return 0;
    Return Number(raw.toFixed(2));
}

Window.alterarModalidade = function (tipo) {
    modalidadePedido = tipo;

    const btnRetirada = document.getElementById(‘btn-retirada’);
    const btnEntrega = document.getElementById(‘btn-entrega’);
    const btnMesa = document.getElementById(‘btn-mesa’);
    if (btnRetirada) btnRetirada.classList.toggle(‘ativo’, tipo === ‘Retirada’);
    if (btnEntrega) btnEntrega.classList.toggle(‘ativo’, tipo === ‘Entrega’);
    if (btnMesa) btnMesa.classList.toggle(‘ativo’, tipo === ‘Mesa’);

    const campoTelefone = document.getElementById(‘campo-telefone’);
    const campoEndereco = document.getElementById(‘campo-endereco’);
    const campoTaxa = document.getElementById(‘campo-taxa-entrega’);

    if (tipo === ‘Mesa’) {
        if (campoTelefone) campoTelefone.style.display = ‘none’;
        if (campoEndereco) campoEndereco.style.display = ‘none’;
        if (campoTaxa) campoTaxa.style.display = ‘none’;
    } else if (tipo === ‘Entrega’) {
        If (campoTelefone) campoTelefone.style.display = ‘block’;
        If (campoEndereco) campoEndereco.style.display = ‘block’;
        If (campoTaxa) campoTaxa.style.display = ‘block’;
    } else {
        If (campoTelefone) campoTelefone.style.display = ‘block’;
        If (campoEndereco) campoEndereco.style.display = ‘none’;
        If (campoTaxa) campoTaxa.style.display = ‘none’;
    }

    renderizarCarrinho();
};

Function renderizarCarrinho() {
    Const container =
        Document.getElementById(‘itens-carrinho’) ||
        Document.getElementById(‘lista-comanda’) ||
        Document.getElementById(‘comanda-itens’);
    Const subtotalEl = document.getElementById(‘subtotal-carrinho’);
    Const linhaTaxaEl = document.getElementById(‘linha-taxa-resumo’);
    Const taxaValorEl = document.getElementById(‘taxa-resumo-valor’);
    Const totalEl =
        Document.getElementById(‘total-carrinho’) ||
        Document.getElementById(‘total-comanda’);

    Const subtotalItens = carrinho.reduce((acc, item) => acc + Number(item.subtotal || 0), 0);
    Const taxaEntrega = obterTaxaEntregaDigitada();
    Const totalGeral = Number((subtotalItens + taxaEntrega).toFixed(2));

    If (subtotalEl) subtotalEl.textContent = formatarMoeda(subtotalItens);
    If (linhaTaxaEl) {
        linhaTaxaEl.style.display = modalidadePedido === ‘Entrega’ ? ‘flex’ : ‘none’;
    }
    If (taxaValorEl) taxaValorEl.textContent = formatarMoeda(taxaEntrega);
    If (totalEl) totalEl.textContent = formatarMoeda(totalGeral);

    If (!container) return;

    If (!carrinho.length) {
        Container.innerHTML = ‘<p class=”carrinho-vazio”>Seu carrinho está vazio.</p>’;
        Return;
    }

    Container.innerHTML = carrinho
        .map((item, idx) => {
            Const linhas = montarLinhasItemDetalhado(item)
                .map((linha) => `<span class=”linha-item-carrinho”>${linha}</span>`)
                .join(‘’);
            Return `
                <div class=”item-carrinho”>
                    <div class=”item-carrinho-corpo”>
                        ${linhas}
                    </div>
                    <button type=”button” onclick=”removerItemCarrinho(${idx})”>Remover</button>
                </div>
            `;
        })
        .join(‘’);
}

Window.removerItemCarrinho = function (index) {
    Carrinho.splice(index, 1);
    renderizarCarrinho();
};

Function obterTelefoneDigitado() {
    If (modalidadePedido === ‘Mesa’) return ‘’;
    Const ids = [‘cliente-telefone’, ‘telefone-cliente’, ‘telefone’, ‘whatsapp’];
    For (const id of ids) {
        Const el = document.getElementById(id);
        If (el && String(el.value || ‘’).trim()) {
            Return String(el.value).trim();
        }
    }
    Return ‘’;
}

Function obterTelefoneComanda(cmd) {
    If (normalizarTexto(cmd?.tipo_pedido) === ‘MESA’) return ‘’;
    Return String(
        Cmd?.cliente_telefone ||
        Cmd?.telefone ||
        Cmd?.whatsapp ||
        ‘’
    ).trim();
}

Function obterTaxaEntregaComanda(cmd) {
    Const val = Number(cmd?.taxa_entrega ?? cmd?.taxaEntrega ?? 0);
    If (!Number.isFinite(val) || val < 0) return 0;
    Return Number(val.toFixed(2));
}

Window.enviarComanda = async function () {
    If (!carrinho.length) {
        Return alert(‘Adicione pelo menos um item à comanda antes de enviar.’);
    }

    Const clienteNome = (document.getElementById(‘cliente-nome’)?.value || ‘’).trim();
    Const clienteTelefone = obterTelefoneDigitado();
    Const clienteEndereco = (document.getElementById(‘cliente-endereco’)?.value || ‘’).trim();
    Const taxaEntrega = obterTaxaEntregaDigitada();
    Const formaPagamento = document.getElementById(‘forma-pagamento’)?.value || ‘PIX’;
    Const observacoes = (document.getElementById(‘observacoes-pedido’)?.value || ‘’).trim();

    If (!clienteNome) {
        Return alert(‘Informe o nome do cliente.’);
    }

    If (modalidadePedido === ‘Entrega’ && !clienteEndereco) {
        Return alert(‘Informe o endereço para entrega.’);
    }

    Const itensNormalizados = carrinho.map((item) => ({
        ...item,
        Nome: obterNomeItemCupom(item)
    }));

    Const subtotalItens = itensNormalizados.reduce((acc, item) => acc + Number(item.subtotal || 0), 0);
    Const total = Number((subtotalItens + taxaEntrega).toFixed(2));

    Let enderecoFinal = ‘Retirada no local’;
    If (modalidadePedido === ‘Entrega’) enderecoFinal = clienteEndereco;
    If (modalidadePedido === ‘Mesa’) enderecoFinal = ‘Consumo na mesa’;

    Const novaComanda = {
        Cliente_nome: clienteNome,
        Cliente_telefone: modalidadePedido === ‘Mesa’ ? null : (clienteTelefone || null),
        Tipo_pedido: modalidadePedido,
        Endereco: enderecoFinal,
        Taxa_entrega: modalidadePedido === ‘Entrega’ ? taxaEntrega : 0,
        Forma_pagamento: formaPagamento,
        Observacoes: observacoes || null,
        Itens: itensNormalizados,
        Total,
        Status: ‘Novo’
    };

    Let { data, error } = await db.from(‘comandas’).insert([novaComanda]).select();

    If (error && /taxa_entrega/i.test(error.message || ‘’)) {
        Const { taxa_entrega: _ignorar, ...semColunaTaxa } = novaComanda;
        Const retry = await db.from(‘comandas’).insert([semColunaTaxa]).select();
        Data = retry.data;
        Error = retry.error;
    }

    If (error) {
        Console.error(‘Erro ao salvar comanda:’, error);
        Return alert(‘Erro ao salvar comanda: ‘ + error.message);
    }

    Const retornoBanco = (Array.isArray(data) && data[0]) ? data[0] : {};
    Const comandaSalva = {
        ...novaComanda,
        ...retornoBanco,
        Id: retornoBanco.id ?? ‘NOVO’,
        Taxa_entrega: retornoBanco.taxa_entrega ?? novaComanda.taxa_entrega,
        Cliente_telefone: retornoBanco.cliente_telefone || novaComanda.cliente_telefone,
        Created_at: retornoBanco.created_at || new Date().toISOString()
    };

    If (!todasComandas.some(© => Number(c.id) === Number(comandaSalva.id))) {
        todasComandas.unshift(comandaSalva);
    }

    Alert(‘Comanda lançada com sucesso!’);
    Carrinho = [];
    If (document.getElementById(‘cliente-nome’)) document.getElementById(‘cliente-nome’).value = ‘’;
    If (document.getElementById(‘cliente-telefone’)) document.getElementById(‘cliente-telefone’).value = ‘’;
    If (document.getElementById(‘cliente-endereco’)) document.getElementById(‘cliente-endereco’).value = ‘’;
    If (document.getElementById(‘taxa-entrega’)) document.getElementById(‘taxa-entrega’).value = ‘0’;
    If (document.getElementById(‘observacoes-pedido’)) document.getElementById(‘observacoes-pedido’).value = ‘’;
    renderizarCarrinho();

    await imprimirComandaPorModalidade(comandaSalva, { silenciosoSemImpressora: true });
};

// ==========================================
// 8. PAINEL ADMIN: TOP 30, PRODUTOS, PEDIDOS, RELATÓRIO E ENTREGAS
// ==========================================
Window.alternarAbaAdmin = function (nomeAba) {
    Document.querySelectorAll(‘.aba-admin’).forEach((btn) => {
        Btn.classList.toggle(‘ativa’, btn.dataset.abaAdmin === nomeAba);
    });

    Const mapaSecoes = {
        Produtos: ‘sec-admin-produtos’,
        Pedidos: ‘sec-admin-pedidos’,
        Relatorio: ‘sec-admin-relatorio’,
        Entregas: ‘sec-admin-entregas’
    };

    Object.entries(mapaSecoes).forEach(([chave, idSecao]) => {
        Const el = document.getElementById(idSecao);
        If (el) {
            El.classList.toggle(‘ativa’, chave === nomeAba);
        }
    });

    If (nomeAba === ‘produtos’) {
        renderizarTop30Admin();
        renderizarListaAdmin();
    }
    If (nomeAba === ‘pedidos’) renderizarPedidosAdmin();
    If (nomeAba === ‘relatorio’) renderizarRelatorioVendas();
    If (nomeAba === ‘entregas’) renderizarEntregasAdmin();
};

Function renderizarTop30Admin() {
    Const container = document.getElementById(‘grid-top30-admin’);
    If (!container) return;

    Const linhas = [];
    For (let pos = 1; pos <= LIMITE_TOP_POSICOES; pos++) {
        Const atual = todosProdutos.find((p) => Number(p.ordem) === pos);
        Const selecionado = atual ? String(atual.id) : ‘’;
        Const opcoesHtml = [‘<option value=””>— Vazio —</option>’]
            .concat(
                todosProdutos.map((p) => {
                    const isSelected = String(p.id) === selecionado ? ‘ selected’ : ‘’;
                    return `<option value=”${p.id}”${isSelected}>${p.nome} (${p.categoria || ‘’})</option>`;
                })
            )
            .join(‘’);

        Linhas.push(`
            <div class=”linha-top30”>
                <span class=”badge-pos”>${pos}º</span>
                <select class=”select-top30” data-pos=”${pos}”>
                    ${opcoesHtml}
                </select>
            </div>
        `);
    }

    Container.innerHTML = linhas.join(‘’);
}

Window.salvarTop30PosicoesAdmin = async function () {
    Const selects = Array.from(document.querySelectorAll(‘.select-top30’));
    If (!selects.length) return;

    Const mapaPosicoes = new Map();
    For (const sel of selects) {
        Const pos = Number(sel.dataset.pos);
        Const prodId = sel.value ? Number(sel.value) : null;
        If (prodId) {
            If (mapaPosicoes.has(prodId)) {
                Return alert(`O mesmo produto foi escolhido em mais de uma posição (${mapaPosicoes.get(prodId)}º e ${pos}º). Escolha produtos diferentes.`);
            }
            mapaPosicoes.set(prodId, pos);
        }
    }

    Try {
        For (const prod of todosProdutos) {
            Const novaOrdem = mapaPosicoes.has(Number(prod.id))
                ? mapaPosicoes.get(Number(prod.id))
                : (Number(prod.ordem) >= 1 && Number(prod.ordem) <= LIMITE_TOP_POSICOES ? 999 : (Number(prod.ordem) || 999));

            If (Number(prod.ordem || 999) !== novaOrdem) {
                Const { error } = await db
                    .from(‘produtos’)
                    .update({ ordem: novaOrdem })
                    .eq(‘id’, prod.id);
                If (error) throw error;
            }
        }

        Await carregarProdutos();
        renderizarTop30Admin();
        renderizarListaAdmin();
        alert(‘Posições de 1º a 30º lugar salvas com sucesso!’);
    } catch (err) {
        Console.error(‘Erro ao salvar Top 30:’, err);
        Alert(‘Erro ao salvar posições: ‘ + err.message);
    }
};

Function configurarFormularioAdmin() {
    Const form = document.getElementById(‘form-produto’);
    If (!form) return;

    Form.addEventListener(‘submit’, async (e) => {
        e.preventDefault();

        const id = (document.getElementById(‘prod-id’)?.value || ‘’).trim();
        const categoria = (document.getElementById(‘prod-categoria’)?.value || ‘’).trim();
        const nome = (document.getElementById(‘prod-nome’)?.value || ‘’).trim();
        const descricao = (document.getElementById(‘prod-descricao’)?.value || ‘’).trim();
        const ordemDigitada = parseInt(document.getElementById(‘prod-ordem’)?.value, 10);
        const ordem = Number.isFinite(ordemDigitada) && ordemDigitada >= 1 && ordemDigitada <= LIMITE_TOP_POSICOES
            ? ordemDigitada
            : 999;
        Const precoG = parseFloat(document.getElementById(‘prod-preco-g’)?.value) || null;
        Const precoM = parseFloat(document.getElementById(‘prod-preco-m’)?.value) || null;
        Const precoDigitado = parseFloat(document.getElementById(‘prod-preco’)?.value) || null;
        Const precoUnico = precoDigitado || precoG || precoM || 0;
        Const max_sabores = parseInt(document.getElementById(‘prod-max-sabores’)?.value, 10) || 1;
        Const arquivoFoto = document.getElementById(‘prod-foto’)?.files?.[0] || null;
        Let imagem_url = (document.getElementById(‘prod-imagem-atual’)?.value || ‘’).trim() || null;

        If (!nome) return alert(‘Informe o nome do produto.’);
        If (!categoria) return alert(‘Selecione a categoria do produto.’);
        If (!precoG && !precoM && !precoUnico) return alert(‘Informe pelo menos um preço (G, M ou Único).’);

        If (arquivoFoto) {
            Const nomeLimpo = arquivoFoto.name.replace(/[^a-zA-Z0-9._-]/g, ‘_’);
            Const nomeArquivo = `${Date.now()}_${nomeLimpo}`;

            Const { error: uploadError } = await db.storage
                .from(‘cardapio’)
                .upload(nomeArquivo, arquivoFoto);

            If (uploadError) {
                Console.error(‘Erro no upload da foto:’, uploadError);
                Return alert(‘Erro no upload da foto: ‘ + uploadError.message);
            }

            Const { data: publicUrlData } = db.storage
                .from(‘cardapio’)
                .getPublicUrl(nomeArquivo);

            Imagem_url = publicUrlData?.publicUrl || null;
        }

        Const dadosProduto = {
            Categoria,
            Nome,
            Descricao,
            Ordem,
            Preco: precoUnico,
            Preco_g: precoG,
            Preco_m: precoM,
            Max_sabores,
            Permite_sabores: max_sabores > 1,
            Imagem_url,
            Disponivel: true
        };

        Let resultado;
        If (id) {
            Resultado = await db.from(‘produtos’).update(dadosProduto).eq(‘id’, id).select();
        } else {
            Resultado = await db.from(‘produtos’).insert([dadosProduto]).select();
        }

        If (resultado.error) {
            Console.error(‘Erro ao salvar produto:’, resultado.error);
            Return alert(‘Erro ao salvar no banco: ‘ + resultado.error.message);
        }

        limparFormularioAdmin();
        await carregarProdutos();
        renderizarTop30Admin();
        renderizarListaAdmin();
        alert(‘Produto salvo com sucesso!’);
    });
}

Window.limparFormularioAdmin = function () {
    Const form = document.getElementById(‘form-produto’);
    If (form) form.reset();
    If (document.getElementById(‘prod-id’)) document.getElementById(‘prod-id’).value = ‘’;
    If (document.getElementById(‘prod-ordem’)) document.getElementById(‘prod-ordem’).value = ‘’;
    If (document.getElementById(‘prod-imagem-atual’)) document.getElementById(‘prod-imagem-atual’).value = ‘’;
};

Window.editarProdutoAdmin = function (id) {
    Const prod = todosProdutos.find((p) => Number(p.id) === Number(id));
    If (!prod) return;

    alternarAbaAdmin(‘produtos’);
    if (document.getElementById(‘prod-id’)) document.getElementById(‘prod-id’).value = prod.id;
    if (document.getElementById(‘prod-categoria’)) document.getElementById(‘prod-categoria’).value = prod.categoria || ‘’;
    if (document.getElementById(‘prod-nome’)) document.getElementById(‘prod-nome’).value = prod.nome || ‘’;
    if (document.getElementById(‘prod-descricao’)) document.getElementById(‘prod-descricao’).value = prod.descricao || ‘’;
    if (document.getElementById(‘prod-ordem’)) {
        const ord = obterOrdemProduto(prod);
        document.getElementById(‘prod-ordem’).value = ord >= 1 && ord <= LIMITE_TOP_POSICOES ? String(ord) : ‘’;
    }
    If (document.getElementById(‘prod-preco-g’)) document.getElementById(‘prod-preco-g’).value = prod.preco_g ?? ‘’;
    If (document.getElementById(‘prod-preco-m’)) document.getElementById(‘prod-preco-m’).value = prod.preco_m ?? ‘’;
    If (document.getElementById(‘prod-preco’)) document.getElementById(‘prod-preco’).value = prod.preco ?? ‘’;
    If (document.getElementById(‘prod-max-sabores’)) document.getElementById(‘prod-max-sabores’).value = prod.max_sabores || 1;
    If (document.getElementById(‘prod-imagem-atual’)) document.getElementById(‘prod-imagem-atual’).value = prod.imagem_url || ‘’;
};

Window.excluirProdutoAdmin = async function (id) {
    If (!confirm(‘Deseja realmente excluir este produto?’)) return;

    Const { error } = await db.from(‘produtos’).delete().eq(‘id’, id);
    If (error) {
        Console.error(‘Erro ao excluir produto:’, error);
        Return alert(‘Erro ao excluir produto: ‘ + error.message);
    }

    Await carregarProdutos();
    renderizarTop30Admin();
    renderizarListaAdmin();
};

Function renderizarListaAdmin() {
    Const lista = document.getElementById(‘lista-produtos-admin’);
    If (!lista) return;

    If (!todosProdutos.length) {
        Lista.innerHTML = ‘<p>Nenhum produto cadastrado ainda.</p>’;
        Return;
    }

    Lista.innerHTML = todosProdutos
        .map((prod) => {
            Const ord = obterOrdemProduto(prod);
            Const rotuloOrdem = ord >= 1 && ord <= LIMITE_TOP_POSICOES ? `${ord}º lugar` : ‘Após 30º’;
            Const precoLabel = ehCategoriaSemTamanho(prod.categoria)
                ? formatarMoeda(prod.preco || prod.preco_g || prod.preco_m)
                : `G: ${formatarMoeda(prod.preco_g || prod.preco)}`;
            Return `
            <div class=”item-admin”>
                <div>
                    <strong>[${rotuloOrdem}] ${prod.nome}</strong>
                    <span>${prod.categoria} — ${precoLabel}</span>
                </div>
                <div class=”acoes-admin”>
                    <button type=”button” onclick=”editarProdutoAdmin(${prod.id})”>Editar</button>
                    <button type=”button” onclick=”excluirProdutoAdmin(${prod.id})”>Excluir</button>
                </div>
            </div>
        `;
        })
        .join(‘’);
}

Async function carregarComandasAdmin() {
    Const { data, error } = await db
        .from(‘comandas’)
        .select(‘*’)
        .order(‘created_at’, { ascending: false })
        .limit(300);

    If (error) {
        Console.error(‘Erro ao carregar comandas:’, error);
        Const container = document.getElementById(‘lista-comandas-admin’);
        If (container) container.innerHTML = `<p>Erro ao carregar pedidos: ${error.message}</p>`;
        Return;
    }

    todasComandas = data || [];
    renderizarPedidosAdmin();
    renderizarRelatorioVendas();
    renderizarEntregasAdmin();
}

Function criarCardComandaHTML(cmd, opcoes = {}) {
    Const { mostrarVisualizar = false } = opcoes;
    Const tipoNorm = normalizarTexto(cmd.tipo_pedido);
    Const isMesa = tipoNorm === ‘MESA’;
    Const isEntrega = tipoNorm.includes(‘ENTREGA’);
    Const telefone = obterTelefoneComanda(cmd);
    Const taxaEntrega = isEntrega ? obterTaxaEntregaComanda(cmd) : 0;
    Const itensResumo = formatarItensComanda(cmd);

    Return `
        <div class=”card-comanda”>
            <div class=”card-comanda-info”>
                <strong>#${cmd.id} — ${cmd.cliente_nome || ‘Cliente’}</strong>
                <p>Data: ${formatarDataHoraBR(cmd.created_at)} | Modalidade: <b>${cmd.tipo_pedido || ‘Retirada’}</b> | Pagamento: ${cmd.forma_pagamento || ‘-‘}</p>
                <p>Status: <b>${cmd.status || ‘Novo’}</b> | Itens: ${itensResumo}</p>
                ${isEntrega && taxaEntrega > 0 ? `<p><small>Taxa de Entrega: ${formatarMoeda(taxaEntrega)}</small></p>` : ‘’}
                ${!isMesa && telefone ? `<small>Tel: ${telefone}</small>` : ‘’}
                ${!isMesa && cmd.endereco ? `<small> — Endereço: ${cmd.endereco}</small>` : ‘’}
                ${cmd.observacoes ? `<p><small>Obs: ${cmd.observacoes}</small></p>` : ‘’}
            </div>
            <div class=”comanda-total”>
                <strong>${formatarMoeda(cmd.total)}</strong>
                <select onchange=”atualizarStatusComanda(${cmd.id}, this.value)”>
                    <option value=”Novo” ${cmd.status === ‘Novo’ ? ‘selected’ : ‘’}>Novo</option>
                    <option value=”Preparando” ${cmd.status === ‘Preparando’ ? ‘selected’ : ‘’}>Preparando</option>
                    <option value=”Saiu para entrega” ${cmd.status === ‘Saiu para entrega’ ? ‘selected’ : ‘’}>Saiu para entrega</option>
                    <option value=”Concluído” ${cmd.status === ‘Concluído’ ? ‘selected’ : ‘’}>Concluído</option>
                </select>
                <div class=”acoes-comanda”>
                    ${mostrarVisualizar ? `<button type=”button” class=”btn-acao-cmd” onclick=”visualizarComanda(${cmd.id})”>Visualizar</button>` : ‘’}
                    <button type=”button” class=”btn-acao-cmd btn-imprimir-cmd” onclick=”imprimirComandaRP80(${cmd.id})”>Reimprimir / RP80</button>
                    <button type=”button” class=”btn-acao-cmd btn-excluir-cmd” onclick=”excluirComanda(${cmd.id})”>Excluir</button>
                </div>
            </div>
        </div>
    `;
}

Function renderizarPedidosAdmin() {
    Const container = document.getElementById(‘lista-comandas-admin’);
    If (!container) return;

    If (!todasComandas.length) {
        Container.innerHTML = ‘<p>Nenhum pedido registrado ainda.</p>’;
        Return;
    }

    Container.innerHTML = todasComandas
        .map((cmd) => criarCardComandaHTML(cmd, { mostrarVisualizar: true }))
        .join(‘’);
}

Function renderizarRelatorioVendas() {
    Const container = document.getElementById(‘lista-relatorio-vendas’);
    Const resumoEl = document.getElementById(‘resumo-relatorio’);
    If (!container) return;

    Const diaFiltro = (document.getElementById(‘filtro-relatorio-dia’)?.value || ‘’).trim();
    Const mesFiltro = (document.getElementById(‘filtro-relatorio-mês’)?.value || ‘’).trim();

    Const filtradas = todasComandas.filter((cmd) => {
        Const chaveDia = obterChaveDiaLocal(cmd.created_at);
        Const chaveMes = obterChaveMesLocal(cmd.created_at);

        If (diaFiltro && chaveDia !== diaFiltro) return false;
        If (!diaFiltro && mesFiltro && chaveMes !== mesFiltro) return false;
        Return true;
    });

    Const totalFaturado = filtradas.reduce((acc, cmd) => acc + Number(cmd.total || 0), 0);

    If (resumoEl) {
        Const rotuloPeriodo = diaFiltro
            ? `Dia ${formatarDiaBR(diaFiltro)}`
            : mesFiltro
                ? `Mês ${mesFiltro}`
                : ‘Todo o período’;

        resumoEl.innerHTML = `
            <div class=”card-resumo”>
                <span>Período</span>
                <strong>${rotuloPeriodo}</strong>
            </div>
            <div class=”card-resumo”>
                <span>Vendas / Pedidos</span>
                <strong>${filtradas.length}</strong>
            </div>
            <div class=”card-resumo”>
                <span>Total em Vendas</span>
                <strong>${formatarMoeda(totalFaturado)}</strong>
            </div>
        `;
    }

    If (!filtradas.length) {
        Container.innerHTML = ‘<p>Nenhuma venda encontrada para o filtro selecionado.</p>’;
        Return;
    }

    Container.innerHTML = filtradas
        .map((cmd) => criarCardComandaHTML(cmd, { mostrarVisualizar: true }))
        .join(‘’);
}

Window.limparFiltrosRelatorio = function () {
    If (document.getElementById(‘filtro-relatorio-dia’)) document.getElementById(‘filtro-relatorio-dia’).value = ‘’;
    If (document.getElementById(‘filtro-relatorio-mês’)) document.getElementById(‘filtro-relatorio-mês’).value = ‘’;
    renderizarRelatorioVendas();
};

Function renderizarEntregasAdmin() {
    Const container = document.getElementById(‘lista-entregas-admin’);
    If (!container) return;

    Const diaFiltro = (document.getElementById(‘filtro-entrega-dia’)?.value || ‘’).trim();
    Const busca = normalizarTexto(document.getElementById(‘filtro-entrega-busca’)?.value || ‘’);

    Const entregas = todasComandas.filter((cmd) => {
        Const tipo = normalizarTexto(cmd.tipo_pedido);
        If (!tipo.includes(‘ENTREGA’)) return false;

        Const chaveDia = obterChaveDiaLocal(cmd.created_at);
        If (diaFiltro && chaveDia !== diaFiltro) return false;

        If (busca) {
            Const telefone = obterTelefoneComanda(cmd);
            Const alvo = normalizarTexto(`${cmd.cliente_nome || ‘’} ${cmd.endereco || ‘’} ${telefone}`);
            If (!alvo.includes(busca)) return false;
        }

        Return true;
    });

    If (!entregas.length) {
        Container.innerHTML = ‘<p>Nenhuma entrega encontrada para o filtro selecionado.</p>’;
        Return;
    }

    Const gruposPorDia = entregas.reduce((acc, cmd) => {
        Const chaveDia = obterChaveDiaLocal(cmd.created_at) || ‘sem-data’;
        If (!acc[chaveDia]) acc[chaveDia] = [];
        Acc[chaveDia].push(cmd);
        Return acc;
    }, {});

    Container.innerHTML = Object.entries(gruposPorDia)
        .map(([chaveDia, listaDia]) => {
            Const subtotalDia = listaDia.reduce((soma, c) => soma + Number(c.total || 0), 0);
            Return `
                <div class=”grupo-dia-entregas”>
                    <div class=”cabecalho-dia-entrega”>
                        <h3>Dia ${formatarDiaBR(chaveDia)} (${listaDia.length} entrega(s))</h3>
                        <strong>Total do dia: ${formatarMoeda(subtotalDia)}</strong>
                    </div>
                    <div class=”lista-comandas-admin”>
                        ${listaDia.map((cmd) => criarCardComandaHTML(cmd, { mostrarVisualizar: true })).join(‘’)}
                    </div>
                </div>
            `;
        })
        .join(‘’);
}

Window.limparFiltrosEntregas = function () {
    If (document.getElementById(‘filtro-entrega-dia’)) document.getElementById(‘filtro-entrega-dia’).value = ‘’;
    If (document.getElementById(‘filtro-entrega-busca’)) document.getElementById(‘filtro-entrega-busca’).value = ‘’;
    renderizarEntregasAdmin();
};

Window.atualizarStatusComanda = async function (id, novoStatus) {
    Const { error } = await db.from(‘comandas’).update({ status: novoStatus }).eq(‘id’, id);
    If (error) {
        Console.error(‘Erro ao atualizar comanda:’, error);
        Return alert(‘Erro ao atualizar status: ‘ + error.message);
    }
    Await carregarComandasAdmin();
};

Window.excluirComanda = async function (id) {
    If (!confirm(`Deseja realmente excluir a comanda #${id}?`)) return;
    Const { error } = await db.from(‘comandas’).delete().eq(‘id’, id);
    If (error) {
        Console.error(‘Erro ao excluir comanda:’, error);
        Return alert(‘Erro ao excluir comanda: ‘ + error.message);
    }
    Await carregarComandasAdmin();
};

// ==========================================
// 9. VISUALIZAÇÃO E IMPRESSÃO BLUETOOTH DUPLA (RP80-PLUS)
// ==========================================
Function sanitizarTextoTermico(texto) {
    Return String(texto || ‘’)
        .replace(/—/g, ‘-‘)
        .replace(/–/g, ‘-‘)
        .normalize(‘NFD’)
        .replace(/[\u0300-\u036f]/g, ‘’)
        .replace(/[^\x20-\x7E\n\r]/g, ‘ ‘);
}

Function quebrarLinhaCupom(texto, largura = 38) {
    Const limpo = sanitizarTextoTermico(texto);
    If (limpo.length <= largura) return [limpo];

    Const partes = [];
    Let atual = limpo;
    While (atual.length > largura) {
        Let corte = atual.lastIndexOf(‘ ‘, largura);
        If (corte <= 10) corte = largura;
        Partes.push(atual.slice(0, corte).trimEnd());
        Atual = atual.slice(corte).trimStart();
    }
    If (atual) partes.push(atual);
    Return partes;
}

Function montarTextoCupomRP80(cmd) {
    Const tipoNorm = normalizarTexto(cmd.tipo_pedido);
    Const isMesa = tipoNorm === ‘MESA’;
    Const isEntrega = tipoNorm.includes(‘ENTREGA’);
    Const telefone = obterTelefoneComanda(cmd);
    Const taxaEntrega = isEntrega ? obterTaxaEntregaComanda(cmd) : 0;
    Const linhas = [];
    Const sepEq = ‘======================================’;
    Const sepTr = ‘--------------------------------------‘;

    Linhas.push(sepEq);
    Linhas.push(‘            LUCCAS PIZZAS             ‘);
    Linhas.push(sepEq);
    Linhas.push(`Comanda: #${cmd.id}`);
    Linhas.push(`Data: ${formatarDataHoraBR(cmd.created_at)}`);
    Linhas.push(`Cliente: ${cmd.cliente_nome || ‘-‘}`);
    If (!isMesa && telefone) linhas.push(`Tel: ${telefone}`);
    Linhas.push(`Tipo: ${cmd.tipo_pedido || ‘Retirada’}`);
    If (isEntrega && cmd.endereco) {
        Linhas.push(...quebrarLinhaCupom(`End: ${cmd.endereco}`, 38));
    }
    Linhas.push(`Pagamento: ${cmd.forma_pagamento || ‘-‘}`);
    Linhas.push(sepTr);
    Linhas.push(‘ITENS:’);

    If (Array.isArray(cmd.itens) && cmd.itens.length) {
        Cmd.itens.forEach((item, indice) => {
            If (indice > 0) {
                Linhas.push(‘’);
            }
            Const linhasItem = montarLinhasItemDetalhado(item);
            linhasItem.forEach((linha) => {
                linhas.push(...quebrarLinhaCupom(linha, 38));
            });
        });
    } else {
        Linhas.push(‘Sem itens listados’);
    }

    If (isEntrega) {
        Linhas.push(sepTr);
        Linhas.push(`Taxa de Entrega: ${formatarMoeda(taxaEntrega)}`);
    }

    If (cmd.observacoes) {
        Linhas.push(sepTr);
        Linhas.push(...quebrarLinhaCupom(`Obs: ${cmd.observacoes}`, 38));
    }

    Linhas.push(sepTr);
    Linhas.push(`TOTAL: ${formatarMoeda(cmd.total)}`);
    Linhas.push(sepEq);
    Linhas.push(‘’);
    Return linhas.join(‘\n’);
}

Function codificarBytesESCPS(textoCupom) {
    Const textoSeguro = sanitizarTextoTermico(textoCupom).replace(/\r?\n/g, ‘\r\n’);
    Const bytesTexto = new Uint8Array(textoSeguro.length);
    For (let i = 0; i < textoSeguro.length; i++) {
        bytesTexto[i] = textoSeguro.charCodeAt(i) & 0x7f;
    }

    Const cabecalho = new Uint8Array([0x1b, 0x40, 0x1b, 0x74, 0x00, 0x1b, 0x21, 0x00, 0x1b, 0x45, 0x01]);
    Const rodape = new Uint8Array([0x1b, 0x45, 0x00, 0x0d, 0x0a, 0x0d, 0x0a, 0x0d, 0x0a, 0x1d, 0x56, 0x42, 0x03]);

    Const payload = new Uint8Array(cabecalho.length + bytesTexto.length + rodape.length);
    Payload.set(cabecalho, 0);
    Payload.set(bytesTexto, cabecalho.length);
    Payload.set(rodape, cabecalho.length + bytesTexto.length);
    Return payload;
}

Function esperarMs(ms) {
    Return new Promise((resolve) => setTimeout(resolve, ms));
}

Function salvarSessaoBluetooth(slot, nome) {
    Try {
        Const atual = JSON.parse(sessionStorage.getItem(STORAGE_BT_KEY) || ‘{}’);
        Atual[slot] = { nome, conectadoEm: Date.now() };
        sessionStorage.setItem(STORAGE_BT_KEY, JSON.stringify(atual));
    } catch (_) {}
}

Function limparSessaoBluetooth(slot) {
    Try {
        Const atual = JSON.parse(sessionStorage.getItem(STORAGE_BT_KEY) || ‘{}’);
        Delete atual[slot];
        sessionStorage.setItem(STORAGE_BT_KEY, JSON.stringify(atual));
    } catch (_) {}
}

Function atualizarBotaoBluetoothUI(slot, conectado) {
    Const idBotao = slot === 2 ? ‘btn-bluetooth-rp80-2’ : ‘btn-bluetooth-rp80’;
    Const btn = document.getElementById(idBotao);
    If (!btn) return;
    Btn.classList.toggle(‘conectado’, Boolean(conectado));
    Btn.textContent = slot === 2 ? ‘ᛒ2’ : ‘ᛒ’;
    Const rotulo = slot === 2 ? ‘Impressora 2 (Entrega)’ : ‘Impressora 1 (RP80-PLUS)’;
    Btn.setAttribute(‘aria-label’, conectado ? `${rotulo} conectada` : `${rotulo} desconectada`);
    Btn.setAttribute(‘title’, conectado ? `${rotulo} conectada` : `${rotulo} desconectada`);
}

Async function obterCaracteristicaEscrita(server) {
    Const services = await server.getPrimaryServices();
    For (const service of services) {
        Const chars = await service.getCharacteristics();
        For (const ch of chars) {
            If (ch.properties.write || ch.properties.writeWithoutResponse) {
                Return ch;
            }
        }
    }
    Return null;
}

Async function tentarReconectarBluetoothEmSegundoPlano() {
    If (!navigator.bluetooth || !navigator.bluetooth.getDevices) return;

    Try {
        Const sessao = JSON.parse(sessionStorage.getItem(STORAGE_BT_KEY) || ‘{}’);
        Const devicesPermitidos = await navigator.bluetooth.getDevices();
        If (!devicesPermitidos.length) return;

        For (const slot of [1, 2]) {
            Const infoSlot = sessao[slot];
            If (!infoSlot) continue;

            Const alvo = devicesPermitidos.find((d) => (d.name || ‘’) === infoSlot.nome) || devicesPermitidos[slot – 1];
            If (!alvo) continue;

            Const server = await alvo.gatt.connect();
            Const ch = await obterCaracteristicaEscrita(server);
            If (!ch) continue;

            impressorasBT[slot].device = alvo;
            impressorasBT[slot].characteristic = ch;
            impressorasBT[slot].nome = alvo.name || (slot === 1 ? ‘RP80-PLUS’ : ‘RP80-PLUS #2’);

            alvo.addEventListener(‘gattserverdisconnected’, () => {
                impressorasBT[slot].characteristic = null;
                atualizarBotaoBluetoothUI(slot, false);
            });

            atualizarBotaoBluetoothUI(slot, true);
        }
    } catch (_) {}
}

Window.conectarImpressoraBluetooth = async function (slot = 1) {
    Const alvoSlot = slot === 2 ? 2 : 1;
    Const slotObj = impressorasBT[alvoSlot];

    If (!navigator.bluetooth) {
        Return alert(
            ‘Seu navegador não suporta Web Bluetooth direto. Use Chrome ou Edge em HTTPS (Android/Windows) ou use a janela de impressão do cupom.’
        );
    }

    Try {
        If (slotObj.device && slotObj.device.gatt.connected && slotObj.characteristic) {
            atualizarBotaoBluetoothUI(alvoSlot, true);
            return alert(`Impressora ${alvoSlot} (${slotObj.nome}) já está conectada.`);
        }

        If (slotObj.device && !slotObj.device.gatt.connected) {
            Const server = await slotObj.device.gatt.connect();
            Const ch = await obterCaracteristicaEscrita(server);
            If (ch) {
                slotObj.characteristic = ch;
                salvarSessaoBluetooth(alvoSlot, slotObj.nome);
                atualizarBotaoBluetoothUI(alvoSlot, true);
                return alert(`Impressora ${alvoSlot} (${slotObj.nome}) reconectada!`);
            }
        }

        Const device = await navigator.bluetooth.requestDevice({
            acceptAllDevices: true,
            optionalServices: [
                ‘000018f0-0000-1000-8000-00805f9b34fb’,
                ‘e7810a71-73ae-499d-8c15-faa9aef0c3f2’,
                ‘49535343-fe7d-4ae5-8fa9-9fafd205e455’
            ]
        });

        Const server = await device.gatt.connect();
        Const characteristicEncontrada = await obterCaracteristicaEscrita(server);

        If (!characteristicEncontrada) {
            Return alert(‘Dispositivo conectado via Bluetooth, mas nenhuma característica de escrita ESC/POS foi exposta.’);
        }

        slotObj.device = device;
        slotObj.characteristic = characteristicEncontrada;
        slotObj.nome = device.name || (alvoSlot === 1 ? ‘RP80-PLUS’ : ‘RP80-PLUS #2’);

        device.addEventListener(‘gattserverdisconnected’, () => {
            slotObj.characteristic = null;
            atualizarBotaoBluetoothUI(alvoSlot, false);
        });

        salvarSessaoBluetooth(alvoSlot, slotObj.nome);
        atualizarBotaoBluetoothUI(alvoSlot, true);
        alert(`Impressora ${alvoSlot} (${slotObj.nome}) conectada!`);
    } catch (err) {
        Console.error(`Erro Bluetooth slot ${alvoSlot}:`, err);
        If (err.name !== ‘NotFoundError’) {
            limparSessaoBluetooth(alvoSlot);
            alert(`Não foi possível conectar a impressora ${alvoSlot}: ` + err.message);
        }
    }
};

Async function enviarTextoParaSlotBluetooth(slot, textoCupom) {
    Const slotObj = impressorasBT[slot];
    If (!slotObj || !slotObj.characteristic || !slotObj.device?.gatt?.connected) {
        Throw new Error(`Impressora ${slot} não conectada`);
    }

    Const payload = codificarBytesESCPS(textoCupom);
    Const tamanhoBloco = 96;

    For (let i = 0; i < payload.length; i += tamanhoBloco) {
        Const fatia = payload.slice(i, i + tamanhoBloco);
        If (slotObj.characteristic.properties.writeWithoutResponse) {
            Await slotObj.characteristic.writeValueWithoutResponse(fatia);
        } else {
            Await slotObj.characteristic.writeValue(fatia);
        }
        Await esperarMs(35);
    }
}

Function enviarCupomViaJanelaImpressao(textoCupom) {
    Const janela = window.open(‘’, ‘_blank’, ‘width=460,height=720’);
    If (!janela) {
        Return alert(‘Permita pop-ups no navegador para abrir o cupom de impressão.’);
    }

    Const textoSeguro = sanitizarTextoTermico(textoCupom)
        .replace(/&/g, ‘&amp;’)
        .replace(/</g, ‘&lt;’)
        .replace(/>/g, ‘&gt;’);

    Janela.document.write(`
        <!DOCTYPE html>
        <html lang=”pt-BR”>
        <head>
            <meta charset=”UTF-8”>
            <title>Cupom RP80-PLUS – Luccas Pizzas</title>
            <style>
                @page { size: 80mm auto; margin: 2mm; }
                Body {
                    Font-family: ‘Courier New’, monospace;
                    Font-size: 20px;
                    Font-weight: 900;
                    Line-height: 1.35;
                    Margin: 0;
                    Padding: 2px;
                    Color: #000000;
                    -webkit-font-smoothing: none;
                }
                Pre {
                    White-space: pre-wrap;
                    Word-break: break-word;
                    Margin: 0;
                    Font-size: 20px;
                    Font-weight: 900;
                    Color: #000000;
                }
            </style>
        </head>
        <body>
            <pre>${textoSeguro}</pre>
            <script>
                Window.onload = function () {
                    Window.print();
                };
            <\/script>
        </body>
        </html>
    `);
    Janela.document.close();
}

Async function imprimirComandaPorModalidade(cmd, opcoes = {}) {
    Const { silenciosoSemImpressora = false } = opcoes;
    Const textoCupom = montarTextoCupomRP80(cmd);
    Const isEntrega = normalizarTexto(cmd.tipo_pedido).includes(‘ENTREGA’);

    Const slot1Conectado = Boolean(impressorasBT[1].characteristic && impressorasBT[1].device?.gatt?.connected);
    Const slot2Conectado = Boolean(impressorasBT[2].characteristic && impressorasBT[2].device?.gatt?.connected);

    If (slot1Conectado) {
        Try {
            Await enviarTextoParaSlotBluetooth(1, textoCupom);

            If (isEntrega && slot2Conectado) {
                Await enviarTextoParaSlotBluetooth(2, textoCupom);
                Alert(`Comanda #${cmd.id} impressa na RP80-PLUS (1) e na impressora 2 (Entrega)!`);
            } else {
                Alert(`Comanda #${cmd.id} enviada para a RP80-PLUS!`);
            }
            Return;
        } catch (err) {
            Console.error(‘Falha na impressão Bluetooth principal:’, err);
            Alert(‘Falha na RP80-PLUS (‘ + err.message + ‘). Abrindo janela de impressão...’);
        }
    }

    If (!silenciosoSemImpressora) {
        enviarCupomViaJanelaImpressao(textoCupom);
    }
}

Window.visualizarComanda = function (id) {
    Const cmd = todasComandas.find(© => Number(c.id) === Number(id));
    If (!cmd) return;

    Const modal = document.getElementById(‘modal-comanda’);
    Const titulo = document.getElementById(‘modal-comanda-titulo’);
    Const preview = document.getElementById(‘cupom-preview’);
    Const btnImprimir = document.getElementById(‘btn-imprimir-modal-comanda’);

    If (titulo) titulo.textContent = `Comanda #${cmd.id} — ${cmd.cliente_nome || ‘’}`;
    If (preview) preview.textContent = montarTextoCupomRP80(cmd);
    If (btnImprimir) {
        btnImprimir.onclick = () => imprimirComandaRP80(cmd.id);
    }

    If (modal) {
        Modal.classList.add(‘ativo’);
        Modal.style.display = ‘flex’;
    }
};

Window.fecharModalComanda = function () {
    Const modal = document.getElementById(‘modal-comanda’);
    If (!modal) return;
    Modal.classList.remove(‘ativo’);
    Modal.style.display = ‘none’;
};

Window.imprimirComandaRP80 = async function (id) {
    Const cmd = todasComandas.find(© => Number(c.id) === Number(id));
    If (!cmd) return;
    Await imprimirComandaPorModalidade(cmd, { silenciosoSemImpressora: false });
};
