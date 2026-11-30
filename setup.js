const { neon } = require('@neondatabase/serverless');

const sql = neon(process.env.DATABASE_URL);

async function setupDatabase() {
  try {
    console.log('🔄 Inicializando e estruturando o banco de dados Neon...');

    // 1. Tabela de Empresas
    await sql`
      CREATE TABLE IF NOT EXISTS empresas (
        id SERIAL PRIMARY KEY,
        razao_social VARCHAR(255) NOT NULL,
        cnpj VARCHAR(18) UNIQUE NOT NULL,
        logo_base64 TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // Garantir Empresa Padrão Inicial
    const empCount = await sql`SELECT id FROM empresas LIMIT 1;`;
    if (empCount.length === 0) {
      await sql`
        INSERT INTO empresas (razao_social, cnpj)
        VALUES ('Minha Empresa Ltda', '00.000.000/0001-00');
      `;
    }

    // 2. Tabela de Colaboradores
    await sql`
      CREATE TABLE IF NOT EXISTS colaboradores (
        id SERIAL PRIMARY KEY,
        empresa_id INT REFERENCES empresas(id) ON DELETE SET NULL,
        nome VARCHAR(255) NOT NULL,
        cpf VARCHAR(14) UNIQUE NOT NULL,
        senha VARCHAR(255) DEFAULT '123456',
        email VARCHAR(255),
        cargo VARCHAR(100) DEFAULT 'Colaborador',
        status VARCHAR(20) DEFAULT 'ATIVO',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // 3. Tabela de Administradores
    await sql`
      CREATE TABLE IF NOT EXISTS administradores (
        id SERIAL PRIMARY KEY,
        usuario VARCHAR(50) UNIQUE NOT NULL,
        senha VARCHAR(255) NOT NULL,
        nome VARCHAR(100) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    await sql`
      INSERT INTO administradores (usuario, senha, nome)
      VALUES ('admin', 'admin', 'Administrador do Sistema')
      ON CONFLICT (usuario) DO NOTHING;
    `;

    // 4. Marcações de Ponto
    await sql`
      CREATE TABLE IF NOT EXISTS marcacoes_ponto (
        id SERIAL PRIMARY KEY,
        colaborador_id INT REFERENCES colaboradores(id) ON DELETE CASCADE,
        data_hora TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        tipo VARCHAR(20) NOT NULL,
        ip_origem VARCHAR(45),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // 5. Atestados
    await sql`
      CREATE TABLE IF NOT EXISTS atestados (
        id SERIAL PRIMARY KEY,
        colaborador_id INT REFERENCES colaboradores(id) ON DELETE CASCADE,
        data_inicio DATE NOT NULL,
        data_fim DATE NOT NULL,
        motivo TEXT NOT NULL,
        arquivo_base64 TEXT,
        nome_arquivo VARCHAR(255),
        status VARCHAR(20) DEFAULT 'PENDENTE',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // 6. Recibos de Pagamento
    await sql`
      CREATE TABLE IF NOT EXISTS recibos_pagamento (
        id SERIAL PRIMARY KEY,
        colaborador_id INT REFERENCES colaboradores(id) ON DELETE CASCADE,
        mes_referencia VARCHAR(20) NOT NULL,
        ano_referencia INT NOT NULL,
        arquivo_base64 TEXT NOT NULL,
        nome_arquivo VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    console.log('✅ Banco de dados 100% estruturado, tabelas corrigidas e conta Admin pronta!');
  } catch (err) {
    console.error('❌ Erro no setup do banco:', err);
  }
}

setupDatabase();
