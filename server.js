const express = require('express');
const cors = require('cors');
const { open } = require('sqlite');
const sqlite3 = require('sqlite3');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('.'));

let db;
let ultimaComandaParaCocina = "Esperando pedido...";

(async () => {
    db = await open({ filename: 'restaurante.db', driver: sqlite3.Database });
    
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pedidos_activos (
            id INTEGER PRIMARY KEY AUTOINCREMENT, 
            mesa INTEGER, 
            producto TEXT, 
            itemBase TEXT
        );
        CREATE TABLE IF NOT EXISTS historial_ventas (
            id INTEGER PRIMARY KEY AUTOINCREMENT, 
            mesa INTEGER, 
            total REAL, 
            detalle TEXT, 
            fecha DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS categorias (
            id INTEGER PRIMARY KEY AUTOINCREMENT, 
            nombre TEXT UNIQUE
        );
        CREATE TABLE IF NOT EXISTS subcategorias (
            id INTEGER PRIMARY KEY AUTOINCREMENT, 
            nombre TEXT, 
            categoria_id INTEGER, 
            FOREIGN KEY(categoria_id) REFERENCES categorias(id)
        );
        CREATE TABLE IF NOT EXISTS productos (
            id INTEGER PRIMARY KEY AUTOINCREMENT, 
            nombre TEXT, 
            precio REAL, 
            costo REAL, 
            categoria_id INTEGER, 
            subcategoria_id INTEGER DEFAULT 0,
            FOREIGN KEY(categoria_id) REFERENCES categorias(id)
        );
        CREATE TABLE IF NOT EXISTS configuracion_mesas (
            id INTEGER PRIMARY KEY,
            numero_mesa INTEGER UNIQUE
        );
    `);
    
    console.log("✅ Servidor: Base de datos vinculada y lista.");
})();

// --- LOGIN ---
app.post('/api/login', (req, res) => {
    const { user, pass } = req.body;
    if (user === "admin" && pass === "123456") {
        res.json({ success: true, token: "TOKEN_" + Math.random().toString(36).substr(2) });
    } else {
        res.status(401).json({ success: false });
    }
});

// --- COMANDAS Y COCINA ---
app.post('/enviar_comanda', async (req, res) => {
    const { mesa, items, textoCocina } = req.body;
    for (let item of items) {
        await db.run('INSERT INTO pedidos_activos (mesa, producto, itemBase) VALUES (?, ?, ?)', 
            [mesa, item.display, item.base]);
    }
    ultimaComandaParaCocina = textoCocina;
    res.json({ status: "ok" });
});

app.get('/cocina', (req, res) => {
    res.json({ comanda: ultimaComandaParaCocina });
});

// --- MESAS Y CUENTAS ---
app.get('/mesas_activas', async (req, res) => {
    const rows = await db.all('SELECT DISTINCT mesa FROM pedidos_activos');
    res.json(rows.map(r => r.mesa));
});

app.get('/cuenta/:mesa', async (req, res) => {
    const rows = await db.all('SELECT producto FROM pedidos_activos WHERE mesa = ?', [req.params.mesa]);
    res.json(rows.map(r => r.producto));
});

// app.post('/cerrar_cuenta', async (req, res) => {
//     const { mesa } = req.body;
//     const items = await db.all('SELECT producto, itemBase FROM pedidos_activos WHERE mesa = ?', [mesa]);
    
//     if (items.length > 0) {
//         let total = 0;
//         const conteo = {};

//         for (let item of items) {
//             // Buscamos el precio real guardado en la tabla productos
//             const prodEnDb = await db.get('SELECT precio FROM productos WHERE nombre = ?', [item.itemBase]);
//             const precio = prodEnDb ? prodEnDb.precio : 0;
//             total += precio;

//             if (!conteo[item.producto]) conteo[item.producto] = { c: 0, p: precio };
//             conteo[item.producto].c++;
//         }

//         const detalleTexto = Object.entries(conteo)
//             .map(([nom, d]) => `• ${d.c}x ${nom} ($${(d.c * d.p).toFixed(2)})`)
//             .join("<br>");

//         await db.run('INSERT INTO historial_ventas (mesa, total, detalle) VALUES (?, ?, ?)', [mesa, total, detalleTexto]);
//         await db.run('DELETE FROM pedidos_activos WHERE mesa = ?', [mesa]);
//         ultimaComandaParaCocina = `MESA ${mesa}: CUENTA CERRADA`;
        
//         res.json({ total });
//     } else {
//         res.json({ total: 0 });
//     }
// });


// app.post('/cerrar_cuenta', async (req, res) => {
//     const { mesa } = req.body;
//     const items = await db.all('SELECT producto, itemBase FROM pedidos_activos WHERE mesa = ?', [mesa]);
    
//     if (items.length > 0) {
//         let total = 0;
//         const conteo = {};

//         for (let item of items) {
//             const prodEnDb = await db.get('SELECT precio FROM productos WHERE nombre = ?', [item.itemBase]);
//             const precio = prodEnDb ? prodEnDb.precio : 0;
//             total += precio;
//             if (!conteo[item.producto]) conteo[item.producto] = { c: 0, p: precio };
//             conteo[item.producto].c++;
//         }

//         // FORMATO PARA LA IMPRESORA (TIQUET DE CLIENTE)
//         const detalleTicket = Object.entries(conteo)
//             .map(([nom, d]) => `${d.c} x ${nom} .... $${(d.c * d.p).toFixed(2)}`)
//             .join("<br>");

//         ultimaComandaParaCocina = `
//             *** CUENTA CERRADA ***<br>
//             MESA ${mesa}<br>
//             ----------------------<br>
//             ${detalleTicket}<br>
//             ----------------------<br>
//             TOTAL: $${total.toFixed(2)}<br>
//             ¡GRACIAS POR SU COMPRA!
//         `;

//         await db.run('INSERT INTO historial_ventas (mesa, total, detalle) VALUES (?, ?, ?)', [mesa, total, detalleTicket]);
//         await db.run('DELETE FROM pedidos_activos WHERE mesa = ?', [mesa]);
        
//         res.json({ total });
//     } else {
//         res.json({ total: 0 });
//     }
// });


app.post('/cerrar_cuenta', async (req, res) => {
    const { mesa } = req.body;
    const items = await db.all('SELECT producto, itemBase FROM pedidos_activos WHERE mesa = ?', [mesa]);
    
    if (items.length > 0) {
        let total = 0;
        const conteo = {};

        for (let item of items) {
            const prodEnDb = await db.get('SELECT precio FROM productos WHERE nombre = ?', [item.itemBase]);
            const precio = prodEnDb ? prodEnDb.precio : 0;
            total += precio;
            if (!conteo[item.producto]) conteo[item.producto] = { c: 0, p: precio };
            conteo[item.producto].c++;
        }

        // FORMATO CORREGIDO: Incluimos el "•" y el "(" para que el reporte pueda calcular costos/ganancias
        const detalleTicket = Object.entries(conteo)
            .map(([nom, d]) => `• ${d.c}x ${nom} ($${(d.c * d.p).toFixed(2)})`)
            .join("<br>");

        ultimaComandaParaCocina = `
            *** CUENTA CERRADA ***<br>
            MESA ${mesa}<br>
            ----------------------<br>
            ${detalleTicket.replace(/<br>/g, '\n')}<br>
            ----------------------<br>
            TOTAL: $${total.toFixed(2)}<br>
            ¡GRACIAS POR SU COMPRA!
        `;

        // Guardamos con el formato que el reporte sí entiende
        await db.run('INSERT INTO historial_ventas (mesa, total, detalle) VALUES (?, ?, ?)', [mesa, total, detalleTicket]);
        await db.run('DELETE FROM pedidos_activos WHERE mesa = ?', [mesa]);
        
        res.json({ total });
    } else {
        res.json({ total: 0 });
    }
});

// --- ADMINISTRACIÓN DEL MENÚ ---
app.get('/api/categorias', async (req, res) => {
    res.json(await db.all('SELECT * FROM categorias'));
});

app.post('/api/categorias', async (req, res) => {
    await db.run('INSERT INTO categorias (nombre) VALUES (?)', [req.body.nombre]);
    res.json({ success: true });
});

app.get('/api/subcategorias/:catId', async (req, res) => {
    res.json(await db.all('SELECT * FROM subcategorias WHERE categoria_id = ?', [req.params.catId]));
});

app.post('/api/subcategorias', async (req, res) => {
    await db.run('INSERT INTO subcategorias (nombre, categoria_id) VALUES (?, ?)', [req.body.nombre, req.body.categoria_id]);
    res.json({ success: true });
});

app.delete('/api/categorias/:id', async (req, res) => {
    // IMPORTANTE: Al borrar categoría padre, borramos sus subcategorías tmb
    await db.run('DELETE FROM subcategorias WHERE categoria_id = ?', [req.params.id]);
    await db.run('DELETE FROM categorias WHERE id = ?', [req.params.id]);
    res.json({ success: true });
});

app.delete('/api/subcategorias/:id', async (req, res) => {
    await db.run('DELETE FROM subcategorias WHERE id = ?', [req.params.id]);
    res.json({ success: true });
});

// ESTA ES LA RUTA DE PRODUCTOS BUENA (UNA SOLA)
app.post('/api/productos', async (req, res) => {
    const { nombre, precio, costo, categoria_id, subcategoria_id } = req.body;
    const finalSubId = subcategoria_id ? subcategoria_id : 0;
    await db.run(
        'INSERT INTO productos (nombre, precio, costo, categoria_id, subcategoria_id) VALUES (?, ?, ?, ?, ?)', 
        [nombre, precio, costo, categoria_id, finalSubId]
    );
    res.json({ success: true });
});

// ELIMINAR PRODUCTO
app.delete('/api/productos/:id', async (req, res) => {
    await db.run('DELETE FROM productos WHERE id = ?', [req.params.id]);
    res.json({ success: true });
});

// ACTUALIZAR PRODUCTO (EDITAR)
app.put('/api/productos/:id', async (req, res) => {
    const { nombre, precio, costo, categoria_id, subcategoria_id } = req.body;
    await db.run(
        `UPDATE productos SET nombre=?, precio=?, costo=?, categoria_id=?, subcategoria_id=? WHERE id=?`,
        [nombre, precio, costo, categoria_id, subcategoria_id, req.params.id]
    );
    res.json({ success: true });
});

// ACTUALIZAR MENU_ADMIN (Para que traiga el nombre de la subcategoría también)
app.get('/api/menu_admin', async (req, res) => {
    res.json(await db.all(`
        SELECT p.*, c.nombre as cat_nombre, IFNULL(s.nombre, 'Sin Sub') as sub_nombre 
        FROM productos p 
        JOIN categorias c ON p.categoria_id = c.id
        LEFT JOIN subcategorias s ON p.subcategoria_id = s.id
    `));
});

// ACTUALIZAR CATEGORÍA PADRE
app.put('/api/categorias/:id', async (req, res) => {
    try {
        const { nombre } = req.body;
        await db.run('UPDATE categorias SET nombre = ? WHERE id = ?', [nombre, req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ACTUALIZAR SUBCATEGORÍA
app.put('/api/subcategorias/:id', async (req, res) => {
    try {
        const { nombre } = req.body;
        await db.run('UPDATE subcategorias SET nombre = ? WHERE id = ?', [nombre, req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Ruta para obtener todas las mesas
app.get('/api/mesas', async (req, res) => {
    const rows = await db.all('SELECT numero_mesa FROM configuracion_mesas ORDER BY numero_mesa ASC');
    res.json(rows.map(r => r.numero_mesa));
});

// Ruta para agregar una mesa
app.post('/api/mesas', async (req, res) => {
    try {
        const { numero } = req.body;
        await db.run('INSERT INTO configuracion_mesas (numero_mesa) VALUES (?)', [numero]);
        res.json({ success: true });
    } catch (e) { res.status(400).json({ error: "Esa mesa ya existe" }); }
});

// Ruta para eliminar una mesa (CON VALIDACIÓN DE CUENTA ABIERTA)
app.delete('/api/mesas/:numero', async (req, res) => {
    const { numero } = req.params;
    const ocupada = await db.get('SELECT 1 FROM pedidos_activos WHERE mesa = ? LIMIT 1', [numero]);
    if (ocupada) {
        return res.status(400).json({ error: "No puedes quitar una mesa que tiene cuenta abierta" });
    }
    await db.run('DELETE FROM configuracion_mesas WHERE numero_mesa = ?', [numero]);
    res.json({ success: true });
});

app.get('/api/reportes', async (req, res) => {
    try {
        const { inicio, fin } = req.query;
        let queryHistorial = 'SELECT * FROM historial_ventas';
        let params = [];

        if (inicio && fin) {
            queryHistorial += ' WHERE date(fecha, "localtime") BETWEEN ? AND ?';
            params = [inicio, fin];
        }
        queryHistorial += ' ORDER BY fecha DESC';

        const ventas = await db.all(queryHistorial, params);
        const productosDb = await db.all('SELECT nombre, costo FROM productos');
        const costosMap = {};
        productosDb.forEach(p => costosMap[p.nombre] = p.costo);

        let ingresos = 0, gastos = 0;
        const resumenProd = {};

        ventas.forEach(v => {
            ingresos += v.total;
            const lineas = v.detalle.split('<br>');
            lineas.forEach(linea => {
                const match = linea.match(/• (\d+)x (.*?) \(/);
                if (match) {
                    const cant = parseInt(match[1]);
                    const nombre = match[2].trim();
                    resumenProd[nombre] = (resumenProd[nombre] || 0) + cant;
                    gastos += ((costosMap[nombre] || 0) * cant);
                }
            });
        });

        res.json({
            ventas,
            metricas: { ingresos, gastos, ganancia: ingresos - gastos },
            resumenProductos: Object.entries(resumenProd)
        .map(([nombre, cantidad]) => ({ nombre, cantidad }))
        .sort((a, b) => b.cantidad - a.cantidad)
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.listen(3000, '0.0.0.0', () => console.log("🚀 Servidor en puerto 3000"));
