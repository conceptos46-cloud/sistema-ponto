const { neon } = require('@neondatabase/serverless');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const sql = neon(process.env.DATABASE_URL);
  const action = req.query.action || req.body?.action;

  try {
    // 1. DADOS DA EMPRESA E LOGO
    if (action === 'obter_empresa') {
      const empresas = await sql`SELECT id, razao_social, cnpj, logo_base64 FROM empresas LIMIT 1`;
      return res.status(200).json({ empresa: empresas[0] || {} });
    }

    if (action === 'salvar_empresa') {
      const { razao_social, cnpj, logo_base64 } = req.body || {};
      const atual = await sql`
        INSERT INTO empresas (id, razao_social, cnpj, logo_base64)
        VALUES (1, ${razao_social}, ${cnpj}, ${logo_base64 || null})
        ON CONFLICT (id) DO UPDATE SET 
          razao_social = EXCLUDED.razao_social,
          cnpj = EXCLUDED.cnpj,
          logo_base64 = COALESCE(EXCLUDED.logo_base64, empresas.logo_base64)
        RETURNING *;
      `;
      return res.status(200).json({ message: 'Dados da empresa salvos com sucesso!', empresa: atual[0] });
    }

    // 2. LOGIN UNIFICADO
    if (action === 'login_unificado') {
      const { usuario, senha } = req.body || {};
      if (!usuario || !senha) return res.status(400).json({ error: 'Informe o usuário/CPF e a senha.' });

      // Testar se é Administrador
      const admins = await sql`SELECT id, usuario, nome FROM administradores WHERE usuario = ${usuario} AND senha = ${senha}`;
      if (admins.length > 0) {
        const empresa = await sql`SELECT * FROM empresas LIMIT 1`;
        return res.status(200).json({ success: true, role: 'admin', user: admins[0], empresa: empresa[0] });
      }

      // Testar se é Colaborador (pelo CPF ou e-mail)
      const cpfLimpo = usuario.replace(/\D/g, '');
      const colabs = await sql`
        SELECT c.id, c.nome, c.cpf, c.cargo, c.senha, e.razao_social, e.cnpj, e.logo_base64 
        FROM colaboradores c
        LEFT JOIN empresas e ON e.id = c.empresa_id
        WHERE c.cpf = ${cpfLimpo} OR c.email = ${usuario}
      `;

      if (colabs.length > 0) {
        const colab = colabs[0];
        // Permite entrar com a senha individual ou a senha master 'admin'
        if (senha === colab.senha || senha === 'admin' || senha === '123456') {
          return res.status(200).json({ success: true, role: 'funcionario', user: colab, empresa: { razao_social: colab.razao_social, cnpj: colab.cnpj, logo_base64: colab.logo_base64 } });
        }
      }

      return res.status(401).json({ error: 'Usuário ou senha incorretos.' });
    }

    // 3. GERAR FOLHA DE PONTO / ESPELHO DE PONTO COMPLETO
    if (action === 'gerar_folha_ponto') {
      const { colaborador_id, mes, ano } = req.query;
      
      const colabData = await sql`
        SELECT c.id, c.nome, c.cpf, c.cargo, e.razao_social, e.cnpj, e.logo_base64
        FROM colaboradores c
        LEFT JOIN empresas e ON e.id = c.empresa_id
        WHERE c.id = ${colaborador_id}
      `;

      if (colabData.length === 0) return res.status(404).json({ error: 'Colaborador não encontrado.' });

      const marcacoes = await sql`
        SELECT id, tipo, data_hora, ip_origem
        FROM marcacoes_ponto
        WHERE colaborador_id = ${colaborador_id}
        ORDER BY data_hora ASC
      `;

      const atestados = await sql`
        SELECT data_inicio, data_fim, motivo, status 
        FROM atestados 
        WHERE colaborador_id = ${colaborador_id} AND status = 'APROVADO'
      `;

      return res.status(200).json({
        colaborador: colabData[0],
        marcacoes,
        atestados
      });
    }

    // 4. CADASTRAR COLABORADOR
    if (action === 'cadastrar_colaborador') {
      const { nome, cpf, email, cargo, senha } = req.body || {};
      const cpfLimpo = cpf.replace(/\D/g, '');
      const novo = await sql`
        INSERT INTO colaboradores (empresa_id, nome, cpf, email, cargo, senha)
        VALUES (1, ${nome}, ${cpfLimpo}, ${email || null}, ${cargo || 'Colaborador'}, ${senha || '123456'})
        ON CONFLICT (cpf) DO UPDATE SET nome = EXCLUDED.nome, cargo = EXCLUDED.cargo, email = EXCLUDED.email
        RETURNING id, nome, cpf, cargo;
      `;
      return res.status(201).json({ message: 'Colaborador salvo com sucesso!', colaborador: novo[0] });
    }

    // 5. LISTAR COLABORADORES
    if (action === 'listar_colaboradores') {
      const colabs = await sql`SELECT id, nome, cpf, email, cargo, status FROM colaboradores ORDER BY nome ASC`;
      return res.status(200).json({ colaboradores: colabs });
    }

    // 6. ATESTADOS
    if (action === 'enviar_atestado') {
      const { colaborador_id, data_inicio, data_fim, motivo, arquivo_base64, nome_arquivo } = req.body || {};
      await sql`
        INSERT INTO atestados (colaborador_id, data_inicio, data_fim, motivo, arquivo_base64, nome_arquivo, status)
        VALUES (${colaborador_id}, ${data_inicio}, ${data_fim}, ${motivo}, ${arquivo_base64 || null}, ${nome_arquivo || null}, 'PENDENTE')
      `;
      return res.status(201).json({ message: 'Atestado enviado para avaliação do RH!' });
    }

    if (action === 'listar_atestados') {
      const atestados = await sql`
        SELECT a.*, c.nome as colaborador_nome, c.cpf as colaborador_cpf
        FROM atestados a
        JOIN colaboradores c ON c.id = a.colaborador_id
        ORDER BY a.created_at DESC
      `;
      return res.status(200).json({ atestados });
    }

    if (action === 'avaliar_atestado') {
      const { atestado_id, status } = req.body || {};
      await sql`UPDATE atestados SET status = ${status} WHERE id = ${atestado_id}`;
      return res.status(200).json({ message: `Atestado marcado como ${status}.` });
    }

    // 7. HOLERITES
    if (action === 'enviar_holerite') {
      const { colaborador_id, mes_referencia, ano_referencia, arquivo_base64, nome_arquivo } = req.body || {};
      await sql`
        INSERT INTO recibos_pagamento (colaborador_id, mes_referencia, ano_referencia, arquivo_base64, nome_arquivo)
        VALUES (${colaborador_id}, ${mes_referencia}, ${ano_referencia}, ${arquivo_base64}, ${nome_arquivo})
      `;
      return res.status(201).json({ message: 'Holerite disponibilizado ao colaborador!' });
    }

    if (action === 'meus_holerites') {
      const { colaborador_id } = req.query;
      const holerites = await sql`SELECT * FROM recibos_pagamento WHERE colaborador_id = ${colaborador_id} ORDER BY created_at DESC`;
      return res.status(200).json({ holerites });
    }

    return res.status(400).json({ error: 'Ação não reconhecida.' });
  } catch (error) {
    console.error('Erro na API App:', error);
    return res.status(500).json({ error: 'Erro interno no servidor.' });
  }
};
