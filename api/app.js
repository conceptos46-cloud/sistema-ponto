const { neon } = require('@neondatabase/serverless');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const sql = neon(process.env.DATABASE_URL);
  const action = req.query.action || req.body?.action;

  try {
    // 1. AUTENTICAÇÃO
    if (action === 'login') {
      const { tipo, usuario, senha, cpf } = req.body || {};

      if (tipo === 'admin') {
        const admins = await sql`SELECT id, usuario, nome FROM administradores WHERE usuario = ${usuario} AND senha = ${senha}`;
        if (admins.length === 0) return res.status(401).json({ error: 'Usuário ou senha de administrador incorretos.' });
        return res.status(200).json({ success: true, role: 'admin', user: admins[0] });
      }

      if (tipo === 'funcionario') {
        const cpfLimpo = (cpf || '').replace(/\D/g, '');
        const colabs = await sql`
          SELECT c.id, c.nome, c.cpf, c.cargo, e.razao_social 
          FROM colaboradores c
          LEFT JOIN empresas e ON e.id = c.empresa_id
          WHERE c.cpf = ${cpfLimpo}
        `;
        if (colabs.length === 0) return res.status(401).json({ error: 'CPF de colaborador não cadastrado.' });
        return res.status(200).json({ success: true, role: 'funcionario', user: colabs[0] });
      }
    }

    // 2. CADASTRAR NOVO COLABORADOR (EXCLUSIVO ADM)
    if (action === 'cadastrar_colaborador') {
      const { nome, cpf, email, cargo } = req.body || {};
      if (!nome || !cpf) return res.status(400).json({ error: 'Nome e CPF são obrigatórios.' });

      const cpfLimpo = cpf.replace(/\D/g, '');
      const emp = await sql`SELECT id FROM empresas LIMIT 1`;
      const empresaId = emp.length > 0 ? emp[0].id : null;

      const novo = await sql`
        INSERT INTO colaboradores (empresa_id, nome, cpf, email, cargo)
        VALUES (${empresaId}, ${nome}, ${cpfLimpo}, ${email || null}, ${cargo || 'Colaborador'})
        ON CONFLICT (cpf) DO UPDATE SET nome = EXCLUDED.nome, email = EXCLUDED.email, cargo = EXCLUDED.cargo
        RETURNING id, nome, cpf, cargo;
      `;
      return res.status(201).json({ message: 'Colaborador cadastrado com sucesso!', colaborador: novo[0] });
    }

    // 3. LISTAR COLABORADORES
    if (action === 'listar_colaboradores') {
      const colabs = await sql`SELECT id, nome, cpf, email, cargo, status FROM colaboradores ORDER BY nome ASC`;
      return res.status(200).json({ colaboradores: colabs });
    }

    // 4. ENVIAR ATESTADO (FUNCIONÁRIO)
    if (action === 'enviar_atestado') {
      const { colaborador_id, data_inicio, data_fim, motivo, arquivo_base64, nome_arquivo, tipo_mime } = req.body || {};
      if (!colaborador_id || !data_inicio || !data_fim || !motivo) {
        return res.status(400).json({ error: 'Preencha os dados do atestado.' });
      }

      await sql`
        INSERT INTO atestados (colaborador_id, data_inicio, data_fim, motivo, arquivo_base64, nome_arquivo, tipo_mime, status)
        VALUES (${colaborador_id}, ${data_inicio}, ${data_fim}, ${motivo}, ${arquivo_base64 || null}, ${nome_arquivo || null}, ${tipo_mime || null}, 'PENDENTE')
      `;
      return res.status(201).json({ message: 'Atestado enviado com sucesso! Aguarde a avaliação do RH.' });
    }

    // 5. AVALIAR ATESTADO (APROVAR OU REJEITAR - ADM)
    if (action === 'avaliar_atestado') {
      const { atestado_id, status, observacao } = req.body || {};
      if (!atestado_id || !['APROVADO', 'REJEITADO'].includes(status)) {
        return res.status(400).json({ error: 'Status de avaliação inválido.' });
      }

      await sql`
        UPDATE atestados
        SET status = ${status}, observacao_admin = ${observacao || null}
        WHERE id = ${atestado_id}
      `;
      return res.status(200).json({ message: `Atestado marcado como ${status}.` });
    }

    // 6. LISTAR ATESTADOS
    if (action === 'listar_atestados') {
      const { colaborador_id } = req.query;
      let atestados;
      if (colaborador_id) {
        atestados = await sql`
          SELECT a.*, c.nome as colaborador_nome 
          FROM atestados a
          JOIN colaboradores c ON c.id = a.colaborador_id
          WHERE a.colaborador_id = ${colaborador_id}
          ORDER BY a.created_at DESC
        `;
      } else {
        atestados = await sql`
          SELECT a.*, c.nome as colaborador_nome, c.cpf as colaborador_cpf
          FROM atestados a
          JOIN colaboradores c ON c.id = a.colaborador_id
          ORDER BY a.status DESC, a.created_at DESC
        `;
      }
      return res.status(200).json({ atestados });
    }

    // 7. DISPONIBILIZAR HOLERITE / RECIBO DE PAGAMENTO (ADM)
    if (action === 'enviar_holerite') {
      const { colaborador_id, mes_referencia, ano_referencia, arquivo_base64, nome_arquivo, tipo_mime } = req.body || {};
      if (!colaborador_id || !arquivo_base64 || !mes_referencia || !ano_referencia) {
        return res.status(400).json({ error: 'Selecione o colaborador, o arquivo e o período.' });
      }

      await sql`
        INSERT INTO recibos_pagamento (colaborador_id, mes_referencia, ano_referencia, arquivo_base64, nome_arquivo, tipo_mime)
        VALUES (${colaborador_id}, ${mes_referencia}, ${ano_referencia}, ${arquivo_base64}, ${nome_arquivo}, ${tipo_mime || 'application/pdf'})
      `;
      return res.status(201).json({ message: 'Recibo de pagamento disponibilizado ao colaborador!' });
    }

    // 8. MEUS HOLERITES (FUNCIONÁRIO)
    if (action === 'meus_holerites') {
      const { colaborador_id } = req.query;
      const holerites = await sql`
        SELECT id, mes_referencia, ano_referencia, nome_arquivo, arquivo_base64, created_at
        FROM recibos_pagamento
        WHERE colaborador_id = ${colaborador_id}
        ORDER BY ano_referencia DESC, created_at DESC
      `;
      return res.status(200).json({ holerites });
    }

    // 9. ENVIAR DOCUMENTO DO COLABORADOR
    if (action === 'enviar_documento') {
      const { colaborador_id, titulo, arquivo_base64, nome_arquivo, tipo_mime } = req.body || {};
      await sql`
        INSERT INTO documentos_colaborador (colaborador_id, titulo, arquivo_base64, nome_arquivo, tipo_mime)
        VALUES (${colaborador_id}, ${titulo}, ${arquivo_base64}, ${nome_arquivo}, ${tipo_mime || 'application/pdf'})
      `;
      return res.status(201).json({ message: 'Documento enviado com sucesso para o arquivo do RH!' });
    }

    // 10. LISTAR DOCUMENTOS (ADM)
    if (action === 'listar_documentos') {
      const { colaborador_id } = req.query;
      let docs;
      if (colaborador_id) {
        docs = await sql`SELECT d.*, c.nome as colaborador_nome FROM documentos_colaborador d JOIN colaboradores c ON c.id = d.colaborador_id WHERE d.colaborador_id = ${colaborador_id}`;
      } else {
        docs = await sql`SELECT d.*, c.nome as colaborador_nome FROM documentos_colaborador d JOIN colaboradores c ON c.id = d.colaborador_id ORDER BY d.created_at DESC`;
      }
      return res.status(200).json({ documentos: docs });
    }

    return res.status(400).json({ error: 'Ação não reconhecida.' });
  } catch (error) {
    console.error('Erro na API App:', error);
    return res.status(500).json({ error: 'Erro interno ao processar requisição.' });
  }
};
