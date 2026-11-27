const { neon } = require('@neondatabase/serverless');

const sql = neon(process.env.DATABASE_URL);

async function updateDatabase() {
  try {
    console.log('Atualizando estrutura do banco de dados no Neon...');

    // 1. Tabela de Administradores
    await sql`
      CREATE TABLE IF NOT EXISTS administradores (
        id SERIAL PRIMARY KEY,
        usuario VARCHAR(50) UNIQUE NOT NULL,
        senha VARCHAR(255) NOT NULL,
        nome VARCHAR(100) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // Cadastrar Admin Padrão
    await sql`
      INSERT INTO administradores (usuario, senha, nome)
      VALUES ('admin', 'admin', 'Administrador do Sistema')
      ON CONFLICT (usuario) DO NOTHING;
    `;

    // 2. Tabela de Feriados
    await sql`
      CREATE TABLE IF NOT EXISTS feriados (
        id SERIAL PRIMARY KEY,
        data DATE UNIQUE NOT NULL,
        descricao VARCHAR(255) NOT NULL,
        tipo VARCHAR(50) DEFAULT 'Nacional',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // 3. Tabela de Atestados
    await sql`
      CREATE TABLE IF NOT EXISTS atestados (
        id SERIAL PRIMARY KEY,
        colaborador_id INT REFERENCES colaboradores(id) ON DELETE CASCADE,
        data_inicio DATE NOT NULL,
        data_fim DATE NOT NULL,
        motivo TEXT NOT NULL,
        cid VARCHAR(20),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // 4. Tabela de Ajustes e Alterações de Ponto (Auditoria Portaria 671)
    await sql`
      CREATE TABLE IF NOT EXISTS ajustes_ponto (
        id SERIAL PRIMARY KEY,
        marcacao_id INT REFERENCES marcacoes_ponto(id) ON DELETE SET NULL,
        colaborador_id INT REFERENCES colaboradores(id) ON DELETE CASCADE,
        data_hora_antiga TIMESTAMP,
        data_hora_nova TIMESTAMP NOT NULL,
        tipo VARCHAR(20) NOT NULL,
        justificativa TEXT NOT NULL,
        admin_usuario VARCHAR(50) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    console.log('✅ Novas tabelas (administradores, feriados, atestados, ajustes_ponto) e conta admin criadas com sucesso!');
  } catch (err) {
    console.error('❌ Erro na atualização do banco:', err);
  }
}

updateDatabase();
