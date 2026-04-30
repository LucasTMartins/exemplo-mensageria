const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const amqp = require('amqplib');

// Verifica se o diretório para persistência do banco de dados local existe
const dbDir = path.resolve(__dirname, 'local_db');
if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
}

// Inicializa ou conecta ao arquivo SQLite
const dbPath = path.join(dbDir, 'database.sqlite');
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) console.error("Erro ao abrir banco de dados SQLite", err.message);
    else console.log("Conectado ao banco de dados SQLite.");
});

// Cria tabela se não existir
db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS clientes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT,
    email TEXT,
    cep TEXT,
    logradouro TEXT,
    localidade TEXT,
    uf TEXT
  )`);
});

const RABBITMQ_URL = 'amqp://localhost';
const QUEUE_LISTAR = 'rpc_clientes_listar';
const QUEUE_SALVAR = 'rpc_clientes_salvar';

async function startRabbitMQ() {
    try {
        const connection = await amqp.connect(RABBITMQ_URL);
        const channel = await connection.createChannel();

        await channel.assertQueue(QUEUE_LISTAR, { durable: false });
        await channel.assertQueue(QUEUE_SALVAR, { durable: false });
        channel.prefetch(1);

        console.log(' [x] Awaiting RPC requests on RabbitMQ...');

        // Rota para listar clientes do SQLite via RabbitMQ
        channel.consume(QUEUE_LISTAR, async (msg) => {
            if (!msg) return;

            db.all("SELECT * FROM clientes ORDER BY id DESC", [], (err, rows) => {
                let response;
                if (err) {
                    response = { error: err.message };
                } else {
                    response = rows.map(r => ({
                        id: r.id,
                        nome: r.nome,
                        email: r.email,
                        cep: r.cep,
                        endereco: {
                            logradouro: r.logradouro,
                            localidade: r.localidade,
                            uf: r.uf
                        }
                    }));
                }

                channel.sendToQueue(msg.properties.replyTo,
                    Buffer.from(JSON.stringify(response)),
                    { correlationId: msg.properties.correlationId }
                );
                channel.ack(msg);
            });
        });

        // Rota para salvar cliente no SQLite via RabbitMQ
        channel.consume(QUEUE_SALVAR, async (msg) => {
            if (!msg) return;

            let data;
            try {
                data = JSON.parse(msg.content.toString());
            } catch (e) {
                data = {};
            }
            const { nome, email, cep, logradouro, localidade, uf } = data;

            if (!nome || !email || !cep) {
                const errorResponse = { error: 'Campos obrigatórios ausentes: nome, email ou cep' };
                channel.sendToQueue(msg.properties.replyTo,
                    Buffer.from(JSON.stringify(errorResponse)),
                    { correlationId: msg.properties.correlationId }
                );
                channel.ack(msg);
                return;
            }

            const stmt = db.prepare(`INSERT INTO clientes (nome, email, cep, logradouro, localidade, uf) VALUES (?, ?, ?, ?, ?, ?)`);
            stmt.run([nome, email, cep, logradouro || '', localidade || '', uf || ''], function (err) {
                let response;
                if (err) {
                    response = { error: err.message };
                } else {
                    response = {
                        mensagem: 'Cliente salvo no SQLite via RabbitMQ com sucesso!',
                        cliente: { id: this.lastID, nome, email, cep }
                    };
                }

                channel.sendToQueue(msg.properties.replyTo,
                    Buffer.from(JSON.stringify(response)),
                    { correlationId: msg.properties.correlationId }
                );
                channel.ack(msg);
            });
            stmt.finalize();
        });

    } catch (error) {
        console.error("Erro ao conectar no RabbitMQ:", error);
        // Tenta reconectar após 2 segundos
        setTimeout(startRabbitMQ, 2000);
    }
}

startRabbitMQ();
