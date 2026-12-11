// ==========================================
// 1. CONFIGURAÇÃO SUPABASE (LUCCAS PIZZAS)
// ==========================================
const SUPABASE_URL = 'https://ofxbuxjljweectdmvznk.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9meGJ1eGpsandlZWN0ZG12em5rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5Njk2NTYsImV4cCI6MjExMjU0NTY1Nn0.bXCw_jZ7l9DpPESvEXANQu-fmPSy_I-7WukyRQAw6qI';

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let todosProdutos = [];
let categoriaAtual = 'PIZZAS SALGADAS';
let carrinho = [];
let modalidadePedido = 'Retirada';
let produtoSelecionadoModal = null;
let tamanhoSelecionadoModal = 'G';

// ==========================================
// 2. INICIALIZAÇÃO AUTOMÁTICA
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
    await carregarProdutos();

    if (document.getElementById('grid-produtos')) {
        configurarAbas();
        renderizarCatalogo();
        renderizarCarrinho();
    }

    if (document.getElementById('form-produto')) {
        configurarFormularioAdmin();
        renderizarListaAdmin();
        carregarComandasAdmin();
    }
});

// ==========================================
// 3. DADOS E CÁLCULOS DO CARDÁPIO
// ==========================================
async function carregarProdutos() {
    const { data, error } = await db
        .from('produtos')
        .select('*')
        .order('nome', { ascending: true });

    if (error) {
        console.error('Erro ao carregar produtos:', error);
        todosProdutos = [];
        return;
    }

    todosProdutos = data || [];
}

function obterPrecoPorTamanho(prod, tamanho = 'G') {
    const m = Number(prod.preco_m || 0);
    const g = Number(prod.preco_g || 0);
    const base = Number(prod.preco || 0);

    if (tamanho === 'M' && m > 0) return m;
    if (tamanho === 'G' && g > 0) return g;
    if (g > 0) return g;
    if (m > 0) return m;
    return base;
}

function calcularPrecoSabores(saboresSelecionados, tamanho = 'G') {
    if (!saboresSelecionados || saboresSelecionados.length === 0) return 0;
    const precos = saboresSelecionados.map((s) => obterPrecoPorTamanho(s, tamanho));
    return Math.max(...precos);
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

    const filtrados = todosProdutos.filter((p) => {
        const disponivel = p.disponivel !== false;
        return disponivel && categoriaCombate(p.categoria, categoriaAtual);
    });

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
            if (precoM > 0 && precoG > 0) {
                precoTexto = `M: ${formatarMoeda(precoM)} | G: ${formatarMoeda(precoG)}`;
            } else if (precoG > 0) {
                precoTexto = `G: ${formatarMoeda(precoG)}`;
            } else if (precoM > 0) {
                precoTexto = `M: ${formatarMoeda(precoM)}`;
            }

            const fotoHtml = prod.imagem_url
                ? `<img src="${prod.imagem_url}" alt="${prod.nome}" class="produto-img" loading="lazy">`
                : `<div class="produto-img sem-foto">Sem foto</div>`;

            return `
                <div class="card-produto">
                    ${fotoHtml}
                    <div class="card-corpo">
                        <h3>${prod.nome}</h3>
                        <p class="descricao">${prod.descricao || ''}</p>
                        <div class="card-rodape">
                            <span class="preco">${precoTexto}</span>
                            <button type="button" class="btn-adicionar" onclick="abrirModalProduto(${prod.id})">
                                Escolher / Adicionar
                            </button>
                        </div>
                    </div>
                </div>
            `;
        })
        .join('');
}

// ==========================================
// 5. MODAL DE SABORES / TAMANHO (OU DIRETO NA COMANDA)
// ==========================================
window.abrirModalProduto = function (produtoId) {
    const prod = todosProdutos.find((p) => Number(p.id) === Number(produtoId));
    if (!prod) return;

    const maxSabores = Number(prod.max_sabores || 1);
    const temM = Number(prod.preco_m || 0) > 0;
    const temG = Number(prod.preco_g || 0) > 0;
    const modal = document.getElementById('modal-produto');

    // Envia direto para a Comanda Atual quando é item simples (1 sabor, sem M/G separados) ou sem modal
    if (!modal || (maxSabores <= 1 && !temM && !temG)) {
        const tam = temG ? 'G' : 'M';
        adicionarDiretoAoCarrinho(prod, [prod], tam);
        return;
    }

    produtoSelecionadoModal = prod;
    tamanhoSelecionadoModal = temG ? 'G' : 'M';

    const titulo = document.getElementById('modal-titulo');
    const desc = document.getElementById('modal-descricao');
    const listaSabores = document.getElementById('lista-sabores');

    if (titulo) titulo.textContent = prod.nome;
    if (desc) desc.textContent = prod.descricao || '';

    if (listaSabores) {
        const opcoesMesmaCategoria = todosProdutos.filter(
            (p) => p.disponivel !== false && categoriaCombate(p.categoria, prod.categoria)
        );

        listaSabores.innerHTML = opcoesMesmaCategoria
            .map((item) => {
                const checked = Number(item.id) === Number(prod.id) ? 'checked' : '';
                return `
                    <label class="sabor-item">
                        <input type="checkbox" class="check-sabor" value="${item.id}" ${checked} onchange="validarLimiteSabores(${maxSabores}); atualizarResumoModal()">
                        <span>${item.nome}</span>
                    </label>
                `;
            })
            .join('');
    }

    atualizarResumoModal();
    modal.classList.add('ativo', 'aberto', 'show');
    modal.style.display = 'flex';
};

window.fecharModalProduto = function () {
    const modal = document.getElementById('modal-produto');
    if (!modal) return;
    modal.classList.remove('ativo', 'aberto', 'show');
    modal.style.display = 'none';
    produtoSelecionadoModal = null;
};

window.selecionarTamanhoModal = function (tam) {
    tamanhoSelecionadoModal = tam;
    atualizarResumoModal();
};

window.validarLimiteSabores = function (maxSabores) {
    const checks = Array.from(document.querySelectorAll('.check-sabor:checked'));
    if (checks.length > maxSabores) {
        checks[checks.length - 1].checked = false;
        alert(`Você pode escolher no máximo ${maxSabores} sabor(es) neste item.`);
    }
};

window.atualizarResumoModal = function () {
    if (!produtoSelecionadoModal) return;
    const checks = Array.from(document.querySelectorAll('.check-sabor:checked'));
    const saboresEscolhidos = checks
        .map((c) => todosProdutos.find((p) => Number(p.id) === Number(c.value)))
        .filter(Boolean);

    const listaFinal = saboresEscolhidos.length ? saboresEscolhidos : [produtoSelecionadoModal];
    const precoCalculado = calcularPrecoSabores(listaFinal, tamanhoSelecionadoModal);

    const elTotal = document.getElementById('modal-preco-total');
    if (elTotal) elTotal.textContent = formatarMoeda(precoCalculado);
};

window.confirmarModalProduto = function () {
    if (!produtoSelecionadoModal) return;
    const checks = Array.from(document.querySelectorAll('.check-sabor:checked'));
    const saboresEscolhidos = checks
        .map((c) => todosProdutos.find((p) => Number(p.id) === Number(c.value)))
        .filter(Boolean);

    const listaFinal = saboresEscolhidos.length ? saboresEscolhidos : [produtoSelecionadoModal];
    adicionarDiretoAoCarrinho(produtoSelecionadoModal, listaFinal, tamanhoSelecionadoModal);
    fecharModalProduto();
};

// ==========================================
// 6. CARRINHO / COMANDA ATUAL
// ==========================================
function adicionarDiretoAoCarrinho(produtoBase, sabores, tamanho) {
    const precoUnitario = calcularPrecoSabores(sabores, tamanho);
    const nomesSabores = sabores.map((s) => s.nome).join(' / ');
    const descricaoItem =
        sabores.length > 1
            ? `${nomesSabores} (${tamanho})`
            : `${produtoBase.nome} (${tamanho})`;

    const existente = carrinho.find(
        (item) => item.nome === descricaoItem && Number(item.preco_unitario) === Number(precoUnitario)
    );

    if (existente) {
        existente.quantidade += 1;
        existente.subtotal = existente.quantidade * existente.preco_unitario;
    } else {
        carrinho.push({
            produto_id: produtoBase.id,
            nome: descricaoItem,
            tamanho,
            sabores: nomesSabores,
            quantidade: 1,
            preco_unitario: precoUnitario,
            subtotal: precoUnitario
        });
    }

    renderizarCarrinho();

    const comandaEl = document.getElementById('comanda-atual') || document.getElementById('itens-carrinho');
    if (comandaEl && window.innerWidth < 900) {
        comandaEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
}

window.alterarModalidade = function (tipo) {
    modalidadePedido = tipo;

    const btnRetirada = document.getElementById('btn-retirada');
    const btnEntrega = document.getElementById('btn-entrega');
    if (btnRetirada) btnRetirada.classList.toggle('ativo', tipo === 'Retirada');
    if (btnEntrega) btnEntrega.classList.toggle('ativo', tipo === 'Entrega');

    const campoEndereco = document.getElementById('campo-endereco') || document.getElementById('cliente-endereco');
    if (campoEndereco) {
        campoEndereco.style.display = tipo === 'Entrega' ? 'block' : 'none';
    }
};

function renderizarCarrinho() {
    const container =
        document.getElementById('itens-carrinho') ||
        document.getElementById('lista-comanda') ||
        document.getElementById('comanda-itens');
    const totalEl =
        document.getElementById('total-carrinho') ||
        document.getElementById('total-comanda');

    const total = carrinho.reduce((acc, item) => acc + Number(item.subtotal || 0), 0);
    if (totalEl) totalEl.textContent = formatarMoeda(total);

    if (!container) return;

    if (!carrinho.length) {
        container.innerHTML = '<p class="carrinho-vazio">Seu carrinho está vazio.</p>';
        return;
    }

    container.innerHTML = carrinho
        .map(
            (item, idx) => `
            <div class="item-carrinho">
                <div>
                    <strong>${item.nome}</strong>
                    <span>${item.quantidade}x ${formatarMoeda(item.preco_unitario)} = ${formatarMoeda(item.subtotal)}</span>
                </div>
                <button type="button" onclick="removerItemCarrinho(${idx})">Remover</button>
            </div>
        `
        )
        .join('');
}

window.removerItemCarrinho = function (index) {
    carrinho.splice(index, 1);
    renderizarCarrinho();
};

window.enviarComanda = async function () {
    if (!carrinho.length) {
        return alert('Adicione pelo menos um item à comanda antes de enviar.');
    }

    const clienteNome = (document.getElementById('cliente-nome')?.value || '').trim();
    const clienteTelefone = (document.getElementById('cliente-telefone')?.value || '').trim();
    const clienteEndereco = (document.getElementById('cliente-endereco')?.value || '').trim();
    const formaPagamento = document.getElementById('forma-pagamento')?.value || 'PIX';
    const observacoes = (document.getElementById('observacoes-pedido')?.value || '').trim();

    if (!clienteNome) {
        return alert('Informe o nome do cliente.');
    }

    if (modalidadePedido === 'Entrega' && !clienteEndereco) {
        return alert('Informe o endereço para entrega.');
    }

    const total = carrinho.reduce((acc, item) => acc + Number(item.subtotal || 0), 0);

    const novaComanda = {
        cliente_nome: clienteNome,
        cliente_telefone: clienteTelefone || null,
        tipo_pedido: modalidadePedido,
        endereco: modalidadePedido === 'Entrega' ? clienteEndereco : 'Retirada no local',
        forma_pagamento: formaPagamento,
        observacoes: observacoes || null,
        itens: carrinho,
        total,
        status: 'Novo'
    };

    const { error } = await db.from('comandas').insert([novaComanda]).select();

    if (error) {
        console.error('Erro ao salvar comanda:', error);
        return alert('Erro ao salvar comanda: ' + error.message);
    }

    alert('Comanda lançada com sucesso!');
    carrinho = [];
    if (document.getElementById('cliente-nome')) document.getElementById('cliente-nome').value = '';
    if (document.getElementById('cliente-telefone')) document.getElementById('cliente-telefone').value = '';
    if (document.getElementById('cliente-endereco')) document.getElementById('cliente-endereco').value = '';
    if (document.getElementById('observacoes-pedido')) document.getElementById('observacoes-pedido').value = '';
    renderizarCarrinho();
};

// ==========================================
// 7. PAINEL DE CONTROLE (ADMIN.HTML)
// ==========================================
function configurarFormularioAdmin() {
    const form = document.getElementById('form-produto');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const id = (document.getElementById('prod-id')?.value || '').trim();
        const categoria = (document.getElementById('prod-categoria')?.value || '').trim();
        const nome = (document.getElementById('prod-nome')?.value || '').trim();
        const descricao = (document.getElementById('prod-descricao')?.value || '').trim();
        const precoM = parseFloat(document.getElementById('prod-preco-m')?.value) || null;
        const precoG = parseFloat(document.getElementById('prod-preco-g')?.value) || null;
        const precoDigitado = parseFloat(document.getElementById('prod-preco')?.value) || null;
        const precoUnico = precoDigitado || precoG || precoM || 0;
        const max_sabores = parseInt(document.getElementById('prod-max-sabores')?.value, 10) || 1;
        const arquivoFoto = document.getElementById('prod-foto')?.files?.[0] || null;
        let imagem_url = (document.getElementById('prod-imagem-atual')?.value || '').trim() || null;

        if (!nome) {
            return alert('Informe o nome do produto.');
        }

        if (!categoria) {
            return alert('Selecione a categoria do produto.');
        }

        if (!precoM && !precoG && !precoUnico) {
            return alert('Informe pelo menos um preço (M, G ou Único).');
        }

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
            preco: precoUnico,
            preco_m: precoM,
            preco_g: precoG,
            max_sabores,
            permite_sabores: max_sabores > 1,
            imagem_url,
            disponivel: true
        };

        let resultado;
        if (id) {
            resultado = await db
                .from('produtos')
                .update(dadosProduto)
                .eq('id', id)
                .select();
        } else {
            resultado = await db
                .from('produtos')
                .insert([dadosProduto])
                .select();
        }

        if (resultado.error) {
            console.error('Erro ao salvar produto:', resultado.error);
            return alert('Erro ao salvar no banco: ' + resultado.error.message);
        }

        limparFormularioAdmin();
        await carregarProdutos();
        renderizarListaAdmin();
        alert('Produto salvo com sucesso!');
    });
}

window.limparFormularioAdmin = function () {
    const form = document.getElementById('form-produto');
    if (form) form.reset();
    if (document.getElementById('prod-id')) document.getElementById('prod-id').value = '';
    if (document.getElementById('prod-imagem-atual')) document.getElementById('prod-imagem-atual').value = '';
};

window.editarProdutoAdmin = function (id) {
    const prod = todosProdutos.find((p) => Number(p.id) === Number(id));
    if (!prod) return;

    if (document.getElementById('prod-id')) document.getElementById('prod-id').value = prod.id;
    if (document.getElementById('prod-categoria')) document.getElementById('prod-categoria').value = prod.categoria || '';
    if (document.getElementById('prod-nome')) document.getElementById('prod-nome').value = prod.nome || '';
    if (document.getElementById('prod-descricao')) document.getElementById('prod-descricao').value = prod.descricao || '';
    if (document.getElementById('prod-preco-m')) document.getElementById('prod-preco-m').value = prod.preco_m ?? '';
    if (document.getElementById('prod-preco-g')) document.getElementById('prod-preco-g').value = prod.preco_g ?? '';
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
        .map(
            (prod) => `
            <div class="item-admin">
                <div>
                    <strong>${prod.nome}</strong>
                    <span>${prod.categoria} — G: ${formatarMoeda(prod.preco_g || prod.preco)}</span>
                </div>
                <div class="acoes-admin">
                    <button type="button" onclick="editarProdutoAdmin(${prod.id})">Editar</button>
                    <button type="button" onclick="excluirProdutoAdmin(${prod.id})">Excluir</button>
                </div>
            </div>
        `
        )
        .join('');
}

async function carregarComandasAdmin() {
    const container = document.getElementById('lista-comandas-admin');
    if (!container) return;

    const { data, error } = await db
        .from('comandas')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(20);

    if (error) {
        console.error('Erro ao carregar comandas:', error);
        container.innerHTML = `<p>Erro ao carregar comandas: ${error.message}</p>`;
        return;
    }

    const comandas = data || [];
    if (!comandas.length) {
        container.innerHTML = '<p>Nenhuma comanda registrada ainda.</p>';
        return;
    }

    container.innerHTML = comandas
        .map((cmd) => {
            const itensTexto = Array.isArray(cmd.itens)
                ? cmd.itens.map((i) => `${i.quantidade || 1}x ${i.nome}`).join(', ')
                : '';

            return `
                <div class="card-comanda">
                    <div>
                        <strong>#${cmd.id} — ${cmd.cliente_nome}</strong>
                        <p>${cmd.tipo_pedido} | Pagamento: ${cmd.forma_pagamento} | Status: <b>${cmd.status || 'Novo'}</b></p>
                        <p>${itensTexto}</p>
                        ${cmd.endereco ? `<small>Endereço: ${cmd.endereco}</small>` : ''}
                    </div>
                    <div class="comanda-total">
                        <strong>${formatarMoeda(cmd.total)}</strong>
                        <select onchange="atualizarStatusComanda(${cmd.id}, this.value)">
                            <option value="Novo" ${cmd.status === 'Novo' ? 'selected' : ''}>Novo</option>
                            <option value="Preparando" ${cmd.status === 'Preparando' ? 'selected' : ''}>Preparando</option>
                            <option value="Saiu para entrega" ${cmd.status === 'Saiu para entrega' ? 'selected' : ''}>Saiu para entrega</option>
                            <option value="Concluído" ${cmd.status === 'Concluído' ? 'selected' : ''}>Concluído</option>
                        </select>
                    </div>
                </div>
            `;
        })
        .join('');
}

window.atualizarStatusComanda = async function (id, novoStatus) {
    const { error } = await db
        .from('comandas')
        .update({ status: novoStatus })
        .eq('id', id);

    if (error) {
        console.error('Erro ao atualizar comanda:', error);
        return alert('Erro ao atualizar status: ' + error.message);
    }

    await carregarComandasAdmin();
};