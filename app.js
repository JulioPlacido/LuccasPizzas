// SUBSTITUA PELAS SUAS CREDENCIAIS DO SUPABASE:
const SUPABASE_URL = 'https://ofxbuxjljweectdmvznk.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9meGJ1eGpsandlZWN0ZG12em5rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5Njk2NTYsImV4cCI6MjExMjU0NTY1Nn0.bXCw_jZ7l9DpPESvEXANQu-fmPSy_I-7WukyRQAw6qI';
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let todosProdutos = [];
let categoriaAtual = 'PIZZAS SALGADAS';
let carrinho = [];
let modalidadePedido = 'Retirada';
let produtoSelecionadoModal = null;
let tamanhoSelecionadoModal = 'G';

document.addEventListener('DOMContentLoaded', async () => {
    await carregarProdutos();

    if (document.getElementById('grid-produtos')) {
        configurarAbas();
        renderizarCatalogo();
    }

    if (document.getElementById('form-produto')) {
        configurarFormularioAdmin();
        renderizarListaAdmin();
        carregarComandasAdmin();
    }
});

async function carregarProdutos() {
    const { data, error } = await db.from('produtos').select('*').order('nome');
    if (!error) todosProdutos = data || [];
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

function calcularPrecoSabores(saboresSelecionados, tamanho) {
    const qtd = saboresSelecionados.length;
    if (qtd === 0) return 0;

    // 1 sabor = valor cheio | 2 sabores = metade (1/2) de cada | 3 sabores = um terço (1/3) de cada
    const fracao = qtd === 2 ? 0.5 : (qtd >= 3 ? 1 / 3 : 1);

    const somaFracionada = saboresSelecionados.reduce((acc, saborObj) => {
        const valorBase = obterPrecoPorTamanho(saborObj, tamanho);
        return acc + (valorBase * fracao);
    }, 0);

    return Number(somaFracionada.toFixed(2));
}

// ================= COMANDA DIGITAL =================

function configurarAbas() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            categoriaAtual = btn.dataset.cat;
            renderizarCatalogo();
        });
    });
}

function selecionarModalidade(modalidade) {
    modalidadePedido = modalidade;
    const btnRetirada = document.getElementById('btn-retirada');
    const btnEntrega = document.getElementById('btn-entrega');
    const grupoEndereco = document.getElementById('grupo-endereco');

    if (modalidade === 'Entrega') {
        btnEntrega.classList.add('active');
        btnRetirada.classList.remove('active');
        grupoEndereco.classList.remove('hidden');
    } else {
        btnRetirada.classList.add('active');
        btnEntrega.classList.remove('active');
        grupoEndereco.classList.add('hidden');
        document.getElementById('cliente-endereco').value = '';
    }
}

function renderizarCatalogo() {
    const grid = document.getElementById('grid-produtos');
    const filtrados = todosProdutos.filter(p => p.categoria === categoriaAtual && p.disponivel);

    if (filtrados.length === 0) {
        grid.innerHTML = `<p style="color:#adb5bd">Nenhum produto cadastrado em ${categoriaAtual}.</p>`;
        return;
    }

    grid.innerHTML = filtrados.map(prod => {
        const temMG = Number(prod.preco_m) > 0 || Number(prod.preco_g) > 0;
        const precoExibicao = temMG
            ? `<div class="card-precos-mg">
                ${Number(prod.preco_m) > 0 ? `<span>M: R$ ${Number(prod.preco_m).toFixed(2).replace('.', ',')}</span>` : ''}
                ${Number(prod.preco_g) > 0 ? `<span>G: R$ ${Number(prod.preco_g).toFixed(2).replace('.', ',')}</span>` : ''}
               </div>`
            : `<span class="card-preco">R$ ${Number(prod.preco).toFixed(2).replace('.', ',')}</span>`;

        return `
            <div class="card-produto" onclick="clicarProduto(${prod.id})">
                <img src="${prod.imagem_url || 'https://placehold.co/400x250/2a2a2a/f4a261?text=Luccas+Pizzas'}" alt="${prod.nome}">
                <div class="card-info">
                    <h3>${prod.nome}</h3>
                    <p class="card-ingredientes">${prod.descricao || ''}</p>
                    ${temMG ? precoExibicao : ''}
                    <div class="card-rodape">
                        ${!temMG ? precoExibicao : '<span></span>'}
                        ${prod.max_sabores > 1 ? `<span class="badge-sabores">Até ${prod.max_sabores} sabores</span>` : ''}
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

function clicarProduto(id) {
    const prod = todosProdutos.find(p => p.id === id);
    if (!prod) return;

    const temMG = Number(prod.preco_m) > 0 || Number(prod.preco_g) > 0;
    if (prod.max_sabores > 1 || temMG) {
        abrirModalSabores(prod, temMG);
    } else {
        adicionarAoCarrinho(prod.nome, '', Number(prod.preco));
    }
}

function abrirModalSabores(prodBase, temMG) {
    produtoSelecionadoModal = prodBase;
    tamanhoSelecionadoModal = Number(prodBase.preco_g) > 0 ? 'G' : 'M';

    document.getElementById('modal-titulo').innerText = prodBase.nome;

    const boxTamanho = document.getElementById('seletor-tamanho-box');
    if (temMG) {
        boxTamanho.classList.remove('hidden');
        document.getElementById('btn-tam-M').classList.toggle('active', tamanhoSelecionadoModal === 'M');
        document.getElementById('btn-tam-G').classList.toggle('active', tamanhoSelecionadoModal === 'G');
    } else {
        boxTamanho.classList.add('hidden');
    }

    const maxSabores = Number(prodBase.max_sabores || 1);
    document.getElementById('modal-instrucao').innerText = maxSabores > 1
        ? `Selecione até ${maxSabores} sabores (2 sabores = metade de cada | 3 sabores = 1/3 de cada):`
        : 'Confirme o tamanho e o item selecionado:';

    const listaOpcoes = maxSabores > 1
        ? todosProdutos.filter(p => p.categoria === prodBase.categoria && p.disponivel)
        : [prodBase];

    const containerOpcoes = document.getElementById('lista-sabores-opcoes');
    containerOpcoes.innerHTML = listaOpcoes.map(sabor => `
        <label class="opcao-sabor">
            <div>
                <input type="checkbox" class="check-sabor" value="${sabor.id}" data-id="${sabor.id}" data-nome="${sabor.nome}"
                    ${sabor.id === prodBase.id ? 'checked' : ''} onchange="atualizarPrecoModal(this)">
                <strong>${sabor.nome}</strong>
                <div style="font-size:0.75rem; color:#adb5bd">${sabor.descricao || ''}</div>
            </div>
            <span class="preco-sabor-item" data-id="${sabor.id}">R$ 0,00</span>
        </label>
    `).join('');

    atualizarPrecoModal();
    document.getElementById('modal-sabores').style.display = 'flex';
}

function selecionarTamanhoModal(tamanho) {
    tamanhoSelecionadoModal = tamanho;
    document.getElementById('btn-tam-M').classList.toggle('active', tamanho === 'M');
    document.getElementById('btn-tam-G').classList.toggle('active', tamanho === 'G');
    atualizarPrecoModal();
}

function atualizarPrecoModal(inputAlterado = null) {
    if (!produtoSelecionadoModal) return;

    const max = Number(produtoSelecionadoModal.max_sabores || 1);
    let checkboxes = Array.from(document.querySelectorAll('.check-sabor:checked'));

    if (checkboxes.length > max && inputAlterado) {
        alert(`Você pode escolher no máximo ${max} sabores!`);
        inputAlterado.checked = false;
        checkboxes = Array.from(document.querySelectorAll('.check-sabor:checked'));
    }

    const qtdMarcados = checkboxes.length;
    const fracao = qtdMarcados === 2 ? 0.5 : (qtdMarcados >= 3 ? 1 / 3 : 1);
    const labelFracao = qtdMarcados === 2 ? ' (1/2)' : (qtdMarcados >= 3 ? ' (1/3)' : '');

    document.querySelectorAll('.preco-sabor-item').forEach(span => {
        const saborObj = todosProdutos.find(p => String(p.id) === String(span.dataset.id));
        const valorBase = saborObj ? obterPrecoPorTamanho(saborObj, tamanhoSelecionadoModal) : 0;
        const valorExibido = qtdMarcados >= 2 ? valorBase * fracao : valorBase;
        span.innerText = `R$ ${valorExibido.toFixed(2).replace('.', ',')}${qtdMarcados >= 2 ? labelFracao : ''}`;
    });

    const saboresObjs = checkboxes
        .map(cb => todosProdutos.find(p => String(p.id) === String(cb.dataset.id)))
        .filter(Boolean);

    const totalPizza = calcularPrecoSabores(saboresObjs, tamanhoSelecionadoModal);
    document.getElementById('preco-modal').innerText = `R$ ${totalPizza.toFixed(2).replace('.', ',')}`;
}

function confirmarSabores() {
    const checkboxes = Array.from(document.querySelectorAll('.check-sabor:checked'));
    if (checkboxes.length === 0) return alert('Selecione pelo menos 1 opção.');

    const temMG = Number(produtoSelecionadoModal.preco_m) > 0 || Number(produtoSelecionadoModal.preco_g) > 0;
    const tagTamanho = temMG ? ` [Tam ${tamanhoSelecionadoModal}]` : '';
    const nomes = checkboxes.map(cb => cb.dataset.nome);

    const saboresObjs = checkboxes
        .map(cb => todosProdutos.find(p => String(p.id) === String(cb.dataset.id)))
        .filter(Boolean);

    const totalPizza = calcularPrecoSabores(saboresObjs, tamanhoSelecionadoModal);
    const rotuloFracao = nomes.length === 2 ? 'Metade/Metade' : (nomes.length >= 3 ? '1/3 cada sabor' : '');

    const titulo = nomes.length > 1
        ? `${nomes.length} Sabores (${rotuloFracao})${tagTamanho}`
        : `${nomes[0]}${tagTamanho}`;

    const detalhe = nomes.length > 1 ? nomes.join(' / ') : '';

    adicionarAoCarrinho(titulo, detalhe, totalPizza);
    fecharModal();
}

function fecharModal() {
    document.getElementById('modal-sabores').style.display = 'none';
}

function adicionarAoCarrinho(nome, detalhe, preco) {
    carrinho.push({ nome, detalhe, preco });
    renderizarCarrinho();
}

function removerDoCarrinho(index) {
    carrinho.splice(index, 1);
    renderizarCarrinho();
}

function renderizarCarrinho() {
    const lista = document.getElementById('lista-itens');
    if (carrinho.length === 0) {
        lista.innerHTML = '<p class="vazio">Nenhum item adicionado.</p>';
        document.getElementById('valor-total').innerText = 'R$ 0,00';
        return;
    }

    let total = 0;
    lista.innerHTML = carrinho.map((item, idx) => {
        total += item.preco;
        return `
            <div class="item-comanda">
                <div>
                    <strong>${item.nome}</strong>
                    ${item.detalhe ? `<small>${item.detalhe}</small>` : ''}
                </div>
                <div>
                    <span>R$ ${item.preco.toFixed(2).replace('.', ',')}</span>
                    <button class="btn-remover" onclick="removerDoCarrinho(${idx})">✕</button>
                </div>
            </div>
        `;
    }).join('');

    document.getElementById('valor-total').innerText = `R$ ${total.toFixed(2).replace('.', ',')}`;
}

async function enviarComanda() {
    const clienteNome = document.getElementById('cliente-nome').value.trim();
    const formaPagamento = document.getElementById('forma-pagamento').value;
    const endereco = modalidadePedido === 'Entrega'
        ? document.getElementById('cliente-endereco').value.trim()
        : '';

    if (!clienteNome) return alert('Informe o nome do cliente.');
    if (modalidadePedido === 'Entrega' && !endereco) {
        return alert('Informe o endereço para entrega.');
    }
    if (carrinho.length === 0) return alert('Adicione itens à comanda antes de enviar.');

    const total = carrinho.reduce((acc, item) => acc + item.preco, 0);

    const { error } = await db.from('comandas').insert([{
        cliente_mesa: clienteNome,
        tipo_pedido: modalidadePedido,
        endereco: endereco || null,
        forma_pagamento: formaPagamento,
        itens: carrinho,
        total: total
    }]);

    if (error) {
        alert('Erro ao salvar comanda: ' + error.message);
    } else {
        alert('Comanda lançada com sucesso!');
        carrinho = [];
        document.getElementById('cliente-nome').value = '';
        document.getElementById('cliente-endereco').value = '';
        renderizarCarrinho();
    }
}

// ================= PAINEL DE CONTROLE (ADMIN) =================

function configurarFormularioAdmin() {
    document.getElementById('form-produto').addEventListener('submit', async (e) => {
        e.preventDefault();

        const id = document.getElementById('prod-id').value;
        const categoria = document.getElementById('prod-categoria').value;
        const nome = document.getElementById('prod-nome').value.trim();
        const descricao = document.getElementById('prod-descricao').value.trim();
        const precoM = parseFloat(document.getElementById('prod-preco-m').value) || null;
        const precoG = parseFloat(document.getElementById('prod-preco-g').value) || null;
        const precoUnico = parseFloat(document.getElementById('prod-preco').value) || precoG || precoM || 0;
        const max_sabores = parseInt(document.getElementById('prod-max-sabores').value);
        const arquivoFoto = document.getElementById('prod-foto').files[0];
        let imagem_url = document.getElementById('prod-imagem-atual').value || null;

        if (!nome) {
            return alert('Informe o nome do produto.');
        }

        if (!precoM && !precoG && !precoUnico) {
            return alert('Informe pelo menos um preço (M, G ou Único).');
        }

        if (arquivoFoto) {
            const nomeArquivo = `${Date.now()}_${arquivoFoto.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
            const { error: uploadError } = await db.storage
                .from('cardapio')
                .upload(nomeArquivo, arquivoFoto);

            if (uploadError) {
                return alert('Erro no upload da foto: ' + uploadError.message);
            }

            const { data: publicUrlData } = db.storage
                .from('cardapio')
                .getPublicUrl(nomeArquivo);
            imagem_url = publicUrlData.publicUrl;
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
            resultado = await db.from('produtos').update(dadosProduto).eq('id', id).select();
        } else {
            resultado = await db.from('produtos').insert([dadosProduto]).select();
        }

        if (resultado.error) {
            console.error('Erro ao salvar produto:', resultado.error);
            return alert('Erro ao salvar no banco: ' + resultado.error.message);
        }

        limparFormulario();
        await carregarProdutos();
        renderizarListaAdmin();
        alert('Produto salvo com sucesso!');
    });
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
            imagem_url
        };

        if (id) {
            await db.from('produtos').update(dadosProduto).eq('id', id);
        } else {
            await db.from('produtos').insert([dadosProduto]);
        }

        limparFormulario();
        await carregarProdutos();
        renderizarListaAdmin();
        alert('Produto salvo com sucesso!');
    });
}

function renderizarListaAdmin() {
    const lista = document.getElementById('lista-produtos-admin');
    lista.innerHTML = todosProdutos.map(p => {
        const resumoPreco = (Number(p.preco_m) > 0 || Number(p.preco_g) > 0)
            ? `M: R$ ${Number(p.preco_m || 0).toFixed(2)} | G: R$ ${Number(p.preco_g || 0).toFixed(2)}`
            : `R$ ${Number(p.preco).toFixed(2)}`;

        return `
            <div class="item-admin-lista">
                <div>
                    <strong>[${p.categoria}] ${p.nome}</strong> — ${resumoPreco}
                    <div style="font-size:0.75rem; color:#adb5bd">${p.descricao || ''}</div>
                </div>
                <div class="acoes-admin">
                    <button style="background:#f4a261; color:#000" onclick="editarProduto(${p.id})">Editar</button>
                    <button style="background:#e63946; color:#fff" onclick="excluirProduto(${p.id})">Excluir</button>
                </div>
            </div>
        `;
    }).join('');
}

function editarProduto(id) {
    const p = todosProdutos.find(item => item.id === id);
    if (!p) return;

    document.getElementById('prod-id').value = p.id;
    document.getElementById('prod-categoria').value = p.categoria;
    document.getElementById('prod-nome').value = p.nome;
    document.getElementById('prod-descricao').value = p.descricao || '';
    document.getElementById('prod-preco-m').value = p.preco_m || '';
    document.getElementById('prod-preco-g').value = p.preco_g || '';
    document.getElementById('prod-preco').value = p.preco || '';
    document.getElementById('prod-max-sabores').value = p.max_sabores || 1;
    document.getElementById('prod-imagem-atual').value = p.imagem_url || '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function excluirProduto(id) {
    if (!confirm('Deseja realmente excluir este item?')) return;
    await db.from('produtos').delete().eq('id', id);
    await carregarProdutos();
    renderizarListaAdmin();
}

function limparFormulario() {
    document.getElementById('form-produto').reset();
    document.getElementById('prod-id').value = '';
    document.getElementById('prod-imagem-atual').value = '';
}

async function carregarComandasAdmin() {
    const { data } = await db.from('comandas').select('*').order('created_at', { ascending: false }).limit(20);
    const lista = document.getElementById('lista-comandas-admin');
    if (!data || data.length === 0) {
        lista.innerHTML = '<p style="color:#adb5bd">Nenhuma comanda registrada.</p>';
        return;
    }

    lista.innerHTML = data.map(c => `
        <div class="item-admin-lista" style="flex-direction:column; align-items:flex-start; gap:6px">
            <div style="display:flex; justify-content:space-between; width:100%">
                <strong>#${c.id} - ${c.cliente_mesa} (${c.tipo_pedido || 'Retirada'})</strong>
                <span style="color:#f4a261; font-weight:bold">R$ ${Number(c.total).toFixed(2)}</span>
            </div>
            <div style="font-size:0.78rem; color:#f8f9fa">
                Pagamento: <strong>${c.forma_pagamento || '-'}</strong>
                ${c.endereco ? ` • Endereço: <strong>${c.endereco}</strong>` : ''}
            </div>
            <div style="font-size:0.8rem; color:#adb5bd">
                ${c.itens.map(i => `• ${i.nome} ${i.detalhe ? `(${i.detalhe})` : ''}`).join('<br>')}
            </div>
        </div>
    `).join('');
}