const amqp = require('amqplib');
const crypto = require('crypto');

const RABBITMQ_URL = 'amqp://localhost';
const QUEUE_LISTAR = 'rpc_clientes_listar';
const QUEUE_SALVAR = 'rpc_clientes_salvar';

async function callRpc(queueName, messageContent) {
    const connection = await amqp.connect(RABBITMQ_URL);
    const channel = await connection.createChannel();

    const q = await channel.assertQueue('', { exclusive: true });
    const correlationId = crypto.randomBytes(16).toString('hex');

    return new Promise((resolve) => {
        channel.consume(q.queue, (msg) => {
            if (msg.properties.correlationId === correlationId) {
                const response = JSON.parse(msg.content.toString());
                resolve(response);
                setTimeout(() => {
                    connection.close();
                }, 500);
            }
        }, { noAck: true });

        channel.sendToQueue(queueName,
            Buffer.from(JSON.stringify(messageContent)),
            {
                correlationId: correlationId,
                replyTo: q.queue
            }
        );
    });
}

async function runTests() {
    console.log("Testando RPC de Salvar Cliente...");
    const saveResponse = await callRpc(QUEUE_SALVAR, {
        nome: "Teste RabbitMQ",
        email: "teste@rabbitmq.com",
        cep: "12345-678"
    });
    console.log("Resposta Salvar:", saveResponse);

    console.log("\nTestando RPC de Listar Clientes...");
    const listResponse = await callRpc(QUEUE_LISTAR, {});
    console.log("Resposta Listar:", listResponse);
}

runTests().catch(console.error);
