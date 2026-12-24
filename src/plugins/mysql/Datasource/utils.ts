import _ from 'lodash';

import { ShardBaseType } from './types';

export function shardRSAEncrypt(data: ShardBaseType, type: string) {
  const cloned = _.cloneDeep(data);
  if (cloned) {
    cloned[`${type}.is_encrypt`] = false;
  }
  return cloned;
}
