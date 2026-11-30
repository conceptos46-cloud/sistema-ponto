const { neon } = require('@neondatabase/serverless');

const sql = neon(process.env.DATABASE_URL);

async function setupDatabase() {
  try {
    console.log('🔄 Atualizando colunas e estrutura no banco Neon...');

    // 1. Criar tabelas caso não existam
    await sql`
      CREATE TABLE IF NOT EXISTS empresas (
        id SERIAL PRIMARY KEY,
        razao_social VARCHAR(255) NOT NULL DEFAULT 'Minha Empresa Ltda',
        cnpj VARCHAR(18) UNIQUE NOT NULL DEFAULT '00.000.000/0001-00',
        logo_base64 TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS colaboradores (
        id SERIAL PRIMARY KEY,
        empresa_id INT DEFAULT 1,
        nome VARCHAR(255) NOT NULL,
        cpf VARCHAR(14) UNIQUE NOT NULL,
        senha VARCHAR(255) DEFAULT '123456',
        email VARCHAR(255),
        cargo VARCHAR(100) DEFAULT 'Colaborador',
        status VARCHAR(20) DEFAULT 'ATIVO',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // 2. MIGRAÇÃO: Adicionar colunas faltantes em tabelas pré-existentes
    await sql`ALTER TABLE empresas ADD COLUMN IF NOT EXISTS logo_base64 TEXT;`;
    await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS empresa_id INT DEFAULT 1;`;
    await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS cargo VARCHAR(100) DEFAULT 'Colaborador';`;
    await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS senha VARCHAR(255) DEFAULT '123456';`;
    await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS email VARCHAR(255);`;
    await sql`ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'ATIVO';`;

    // Garante empresa padrão
    await sql`
      INSERT INTO empresas (id, razao_social, cnpj)
      VALUES (1, 'Minha Empresa Ltda', '00.000.000/0001-00')
      ON CONFLICT (id) DO NOTHING;
    `;

    // Administradores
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

    // Marcacoes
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

    // Atestados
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

    // Recibos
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

    console.log('✅ Migração concluída com sucesso! A coluna "cargo" e todas as outras foram criadas no Neon.');
  } catch (err) {
    console.error('❌ Erro no setup:', err);
  }
}

setupDatabase();
