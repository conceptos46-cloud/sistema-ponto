const { neon } = require('@neondatabase/serverless');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const sql = neon(process.env.DATABASE_URL);

  try {
    const action = req.query.action || req.body?.action;

    // --- AUTENTICAÇÃO ---
    if (action === 'login') {
      const { tipo, usuario, senha, cpf } = req.body || {};

      if (tipo === 'admin') {
        const admins = await sql`
          SELECT id, usuario, nome FROM administradores 
          WHERE usuario = ${usuario} AND senha = ${senha}
        `;
        if (admins.length === 0) {
          return res.status(401).json({ error: 'Usuário ou senha de administrador inválidos.' });
        }
        return res.status(200).json({ success: true, role: 'admin', user: admins });
      }

      if (tipo === 'funcionario') {
        const cpfLimpo = (cpf || '').replace(/\D/g, '');
        const colabs = await sql`
          SELECT c.id, c.nome, c.cpf, e.razao_social 
          FROM colaboradores c
          JOIN empresas e ON e.id = c.empresa_id
          WHERE c.cpf = ${cpfLimpo}
        `;
        if (colabs.length === 0) {
          return res.status(401).json({ error: 'CPF de colaborador não encontrado.' });
        }
        return res.status(200).json({ success: true, role: 'funcionario', user: colabs });
      }

      return res.status(400).json({ error: 'Tipo de login inválido.' });
    }

    // --- EXTRAIR PONTO / ESPELHO DE PONTO ---
    if (action === 'extrair_ponto') {
      const { colaborador_id, mes, ano } = req.query;
      
      let queryColabs;
      if (colaborador_id) {
        queryColabs = await sql`
          SELECT c.id, c.nome, c.cpf, e.razao_social, e.cnpj
          FROM colaboradores c
          JOIN empresas e ON e.id = c.empresa_id
          WHERE c.id = ${colaborador_id}
        `;
      } else {
        queryColabs = await sql`
          SELECT c.id, c.nome, c.cpf, e.razao_social, e.cnpj
          FROM colaboradores c
          JOIN empresas e ON e.id = c.empresa_id
          ORDER BY c.nome ASC
        `;
      }

      const relatorios = [];
      for (const colab of queryColabs) {
        const marcacoes = await sql`
          SELECT id, tipo, data_hora, ip_origem
          FROM marcacoes_ponto
          WHERE colaborador_id = ${colab.id}
          ORDER BY data_hora ASC
        `;

        const atestadosColab = await sql`
          SELECT data_inicio, data_fim, motivo FROM atestados WHERE colaborador_id = ${colab.id}
        `;

        relatorios.push({ colaborador: colab, marcacoes, atestados: atestadosColab });
      }

      const feriados = await sql`SELECT data, descricao FROM feriados ORDER BY data ASC`;

      return res.status(200).json({ relatorios, feriados });
    }

    // --- FAZER ALTERAÇÕES / AJUSTES DE PONTO ---
    if (action === 'ajustar_ponto') {
      const { colaborador_id, marcacao_id, data_hora_nova, tipo, justificativa, admin_usuario } = req.body || {};

      if (!colaborador_id || !data_hora_nova || !tipo || !justificativa) {
        return res.status(400).json({ error: 'Dados incompletos para ajuste de ponto.' });
      }

      let dataHoraAntiga = null;
      if (marcacao_id) {
        const atual = await sql`SELECT data_hora FROM marcacoes_ponto WHERE id = ${marcacao_id}`;
        if (atual.length > 0) dataHoraAntiga = atual.data_hora;

        await sql`
          UPDATE marcacoes_ponto
          SET data_hora = ${data_hora_nova}, tipo = ${tipo}
          WHERE id = ${marcacao_id}
        `;
      } else {
        await sql`
          INSERT INTO marcacoes_ponto (colaborador_id, tipo, data_hora, ip_origem)
          VALUES (${colaborador_id}, ${tipo}, ${data_hora_nova}, 'Inclusão Manual ADM')
        `;
      }

      await sql`
        INSERT INTO ajustes_ponto (marcacao_id, colaborador_id, data_hora_antiga, data_hora_nova, tipo, justificativa, admin_usuario)
        VALUES (${marcacao_id || null}, ${colaborador_id}, ${dataHoraAntiga}, ${data_hora_nova}, ${tipo}, ${justificativa}, ${admin_usuario || 'admin'})
      `;

      return res.status(200).json({ message: 'Ajuste de ponto registrado com sucesso!' });
    }

    // --- GESTÃO DE FERIADOS ---
    if (action === 'feriados') {
      if (req.method === 'POST') {
        const { data, descricao, tipo } = req.body || {};
        if (!data || !descricao) return res.status(400).json({ error: 'Data e descrição são obrigatórias.' });

        await sql`
          INSERT INTO feriados (data, descricao, tipo)
          VALUES (${data}, ${descricao}, ${tipo || 'Nacional'})
          ON CONFLICT (data) DO UPDATE SET descricao = EXCLUDED.descricao
        `;
        return res.status(201).json({ message: 'Feriado cadastrado com sucesso!' });
      }

      const feriados = await sql`SELECT id, data, descricao, tipo FROM feriados ORDER BY data DESC`;
      return res.status(200).json({ feriados });
    }

    // --- GESTÃO DE ATESTADOS ---
    if (action === 'atestados') {
      if (req.method === 'POST') {
        const { colaborador_id, data_inicio, data_fim, motivo, cid } = req.body || {};
        if (!colaborador_id || !data_inicio || !data_fim || !motivo) {
          return res.status(400).json({ error: 'Preencha todos os campos obrigatórios do atestado.' });
        }

        await sql`
          INSERT INTO atestados (colaborador_id, data_inicio, data_fim, motivo, cid)
          VALUES (${colaborador_id}, ${data_inicio}, ${data_fim}, ${motivo}, ${cid || null})
        `;
        return res.status(201).json({ message: 'Atestado registrado com sucesso!' });
      }

      const atestados = await sql`
        SELECT a.id, a.data_inicio, a.data_fim, a.motivo, a.cid, c.nome as colaborador_nome
        FROM atestados a
        JOIN colaboradores c ON c.id = a.colaborador_id
        ORDER BY a.data_inicio DESC
      `;
      return res.status(200).json({ atestados });
    }

    // --- LISTAR COLABORADORES ---
    if (action === 'colaboradores') {
      const colabs = await sql`SELECT id, nome, cpf FROM colaboradores ORDER BY nome ASC`;
      return res.status(200).json({ colaboradores: colabs });
    }

    return res.status(400).json({ error: 'Ação não reconhecida.' });
  } catch (error) {
    console.error('Erro na API Admin:', error);
    return res.status(500).json({ error: 'Erro interno no servidor de administração.' });
  }
};
