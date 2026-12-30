
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const gstin = searchParams.get('gstin');

  if (!gstin) {
    return NextResponse.json({ error: 'GSTIN is required' }, { status: 400 });
  }

  const apiKey = process.env.GST_API_KEY;
  const apiUrl = process.env.GST_API_URL;

  // If no API key is provided, we return a specific error that the frontend can handle gracefully
  if (!apiKey || !apiUrl) {
    return NextResponse.json({ 
      error: 'API configuration missing',
      configMissing: true 
    }, { status: 500 });
  }

  try {
    const response = await fetch(`${apiUrl}?gstin=${gstin}&key=${apiKey}`);
    const data = await response.json();

    if (!response.ok) throw new Error(data.message || 'Identity lookup failed.');

    // This mapping depends on the chosen provider. 
    // Assuming a generic structure for standard GST APIs.
    return NextResponse.json({
      legalName: data.legalName || data.lgnm || data.tradeName || '',
      address: data.address || data.adr || `${data.building || ''} ${data.street || ''} ${data.locality || ''}`.trim(),
      city: data.city || data.town || data.dst || '',
      state: data.state || data.stcd || '',
      pincode: data.pincode || data.zip || data.pncd || ''
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
