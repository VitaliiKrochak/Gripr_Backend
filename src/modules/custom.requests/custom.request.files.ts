import { BadRequestException } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import type { DatabaseExecutor } from '../../integrations/database/database.client';
import { printFiles } from '../../integrations/database/database.schema';
import type {
  CustomRequest,
  RequestModelFile,
} from '../../integrations/database/database.schema';
import type { AdminRequestModelFileDto } from './custom.request.dto';

/** The customer's own uploaded model files, in the order they were sent. */
export async function resolveModelFiles(
  executor: DatabaseExecutor,
  ids: string[],
  customerId: string,
): Promise<RequestModelFile[]> {
  if (!ids.length) {
    return [];
  }

  const rows = await executor
    .select({
      id: printFiles.id,
      name: printFiles.fileName,
      status: printFiles.status,
    })
    .from(printFiles)
    .where(
      and(inArray(printFiles.id, ids), eq(printFiles.customerId, customerId)),
    );
  const byId = new Map(rows.map((row) => [row.id, row]));

  return ids.map((id) => {
    const file = byId.get(id);

    if (!file) {
      throw new BadRequestException('Unknown model file');
    }

    if (file.status === 'uploading' || file.status === 'failed') {
      throw new BadRequestException(
        `The model file "${file.name}" was not uploaded correctly`,
      );
    }

    return { id: file.id, name: file.name };
  });
}

/** Current state of the model files of several requests, by file id. */
export async function loadModelFiles(
  executor: DatabaseExecutor,
  requests: Array<Pick<CustomRequest, 'modelFiles'>>,
): Promise<Map<string, AdminRequestModelFileDto>> {
  const ids = requests.flatMap(({ modelFiles }) =>
    modelFiles.map(({ id }) => id),
  );

  if (!ids.length) {
    return new Map();
  }

  const rows = await executor
    .select()
    .from(printFiles)
    .where(inArray(printFiles.id, ids));

  return new Map(
    rows.map((file) => [
      file.id,
      {
        id: file.id,
        name: file.fileName,
        status: file.status,
        error: file.error,
        sizeBytes: file.sizeBytes,
        volumeMl: file.volumeMl,
        sizeMm: file.sizeMm,
        isWatertight: file.isWatertight,
        // The resin printer of the Lab does not matter for jewelry.
        warnings: file.warnings.filter(
          (warning) => warning !== 'exceeds_build_volume',
        ),
      },
    ]),
  );
}
